import { Router, type Request, type Response } from 'express'
import { getAdapter, detectPlatform, createContext } from '../services/contestSubmit.js'
import { validateUrl } from '../services/urlFetcher.js'

type ContestRequestBody = {
  url?: string
  cookies?: string
  problemId?: string
  source?: string
  language?: string
  submissionId?: string
  platform?: string
}

const router = Router()

// POST /api/contest/problems — Fetch contest problem list
router.post('/problems', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ContestRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''

  if (!url) {
    res.status(400).json({ ok: false, error: 'Contest URL is required' })
    return
  }
  if (url.length > 500) {
    res.status(400).json({ ok: false, error: 'URL is too long' })
    return
  }

  try {
    const platform = detectPlatform(url)
    const adapter = getAdapter(platform)
    const { contestId, baseUrl } = adapter.parseContestUrl(url)

    await validateUrl(baseUrl)

    const problems = await adapter.fetchProblems(contestId, cookies)
    res.status(200).json({ ok: true, platform, contestId, problems })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    res.status(200).json({ ok: false, error: msg })
  }
})

// POST /api/contest/submit — Submit code
router.post('/submit', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ContestRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''
  const problemId = typeof body.problemId === 'string' ? body.problemId.trim() : ''
  const source = typeof body.source === 'string' ? body.source : ''
  const language = typeof body.language === 'string' ? body.language.trim() : 'cpp17'

  console.log('=========================================')
  if (!url) {
    res.status(400).json({ ok: false, error: 'Contest URL is required' })
    return
  }
  if (!problemId) {
    res.status(400).json({ ok: false, error: 'Problem ID is required' })
    return
  }
  if (!source) {
    res.status(400).json({ ok: false, error: 'Source code is required' })
    return
  }
  if (source.length > 500_000) {
    res.status(400).json({ ok: false, error: 'Source code is too large (max 500KB)' })
    return
  }

  try {
    const platform = detectPlatform(url)
    const adapter = getAdapter(platform)
    const parsed = adapter.parseContestUrl(url)

    await validateUrl(parsed.baseUrl)

    const result = await adapter.submit({
      contestUrl: parsed.baseUrl,
      cookies,
      problemId,
      source,
      language,
    })

    res.status(200).json(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    res.status(200).json({ ok: false, error: msg })
  }
})

// POST /api/contest/status — Check submission verdict
router.post('/status', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ContestRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''
  const submissionId = typeof body.submissionId === 'string' ? body.submissionId.trim() : ''
  const platform = typeof body.platform === 'string' ? body.platform.trim() : ''

  if (!url) {
    res.status(400).json({ ok: false, error: 'Contest URL is required', verdict: 'Error' })
    return
  }
  if (!submissionId) {
    res.status(400).json({ ok: false, error: 'Submission ID is required', verdict: 'Error' })
    return
  }

  try {
    const detectedPlatform = platform || detectPlatform(url)
    const adapter = getAdapter(detectedPlatform)
    const { baseUrl } = adapter.parseContestUrl(url)

    const result = await adapter.checkStatus({
      contestUrl: baseUrl,
      cookies,
      submissionId,
    })

    res.status(200).json(result)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    res.status(200).json({ ok: false, error: msg, verdict: 'Error' })
  }
})

// POST /api/contest/verify — Verify cookies are valid
router.post('/verify', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ContestRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''

  if (!url) {
    res.status(400).json({ ok: false, error: 'Contest URL is required' })
    return
  }
  if (!cookies) {
    res.status(400).json({ ok: false, error: 'Cookies are required' })
    return
  }

  try {
    const platform = detectPlatform(url)
    const adapter = getAdapter(platform)
    const { baseUrl } = adapter.parseContestUrl(url)

    await validateUrl(baseUrl)

    // Use Playwright to verify cookies (bypasses Cloudflare)
    const { browser, page } = await createContext(cookies)

    try {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })

      const html = await page.content()

      // Check for Cloudflare challenge
      if (
        html.includes('cf-challenge') ||
        html.includes('Checking your browser') ||
        html.includes('Just a moment')
      ) {
        res.status(200).json({
          ok: false,
          error: 'Cloudflare challenge. Your cookies may be invalid.',
        })
        return
      }

      // Check for logged-in indicators
      const lowerHtml = html.toLowerCase()
      const isLoggedIn =
        lowerHtml.includes('logout') ||
        lowerHtml.includes('enter') ||
        lowerHtml.includes('my account') ||
        lowerHtml.includes('submit solution') ||
        (lowerHtml.includes('problem') && lowerHtml.includes('submit'))

      if (isLoggedIn) {
        // Try to extract handle/username
        let handle = ''
        const handleMatch = html.match(/href="\/profile\/([A-Za-z0-9_]+)"/)
        if (handleMatch) {
          handle = handleMatch[1]!
        }

        res.status(200).json({ ok: true, handle: handle || undefined })
      } else {
        res.status(200).json({
          ok: false,
          error: 'Could not verify login. Cookies may be invalid or expired.',
        })
      }
    } finally {
      await browser.close()
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    res.status(200).json({ ok: false, error: msg })
  }
})

// POST /api/contest/problem-statement — Fetch problem statement HTML
router.post('/problem-statement', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as ContestRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''

  if (!url) {
    res.status(400).json({ ok: false, error: 'Problem URL is required' })
    return
  }
  if (url.length > 500) {
    res.status(400).json({ ok: false, error: 'URL is too long' })
    return
  }

  try {
    const platform = detectPlatform(url)
    const adapter = getAdapter(platform)
    if (!adapter.fetchProblemStatement) {
      res.status(200).json({
        ok: false,
        error: `Problem statements are not supported for ${platform}`,
      })
      return
    }

    const html = await adapter.fetchProblemStatement(url, cookies)
    res.status(200).json({ ok: true, html })
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'
    res.status(200).json({ ok: false, error: msg })
  }
})

export default router
