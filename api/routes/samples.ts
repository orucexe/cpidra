import { Router, type Request, type Response } from 'express'
import { safeFetch, validateUrl } from '../services/urlFetcher.js'
import { extractSamples } from '../services/sampleScraper.js'
import { fetchCodeforcesHtml, isCodeforcesHost } from '../services/codeforcesBrowser.js'

type SamplesRequestBody = {
  url?: string
  /** Codeforces session cookies from Settings (optional but recommended for CF) */
  cookies?: string
}

type SamplesResponseBody =
  | { ok: true; samples: Array<{ input: string; output: string }>; host: string }
  | { ok: false; error: string }

const router = Router()

const FETCH_PREFIX = '__FETCH__'

/** If a sample field starts with __FETCH__https://..., fetch that URL and return its body. */
async function resolveReferenced(field: string): Promise<string> {
  if (!field.startsWith(FETCH_PREFIX)) return field
  const url = field.slice(FETCH_PREFIX.length)
  if (!url) return ''
  try {
    const res = await safeFetch(url, { maxBytes: 500_000, timeoutMs: 8_000, maxRedirects: 2 })
    return res.body
  } catch {
    return ''
  }
}

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as SamplesRequestBody
  const url = typeof body.url === 'string' ? body.url.trim() : ''
  const cookies = typeof body.cookies === 'string' ? body.cookies.trim() : ''

  if (!url) {
    res.status(400).json({ ok: false, error: 'URL is required' } satisfies SamplesResponseBody)
    return
  }
  if (url.length > 500) {
    res.status(400).json({ ok: false, error: 'URL is too long' } satisfies SamplesResponseBody)
    return
  }
  if (cookies.length > 20_000) {
    res.status(400).json({ ok: false, error: 'Cookies string is too long' } satisfies SamplesResponseBody)
    return
  }

  try {
    let html: string
    let finalUrl: string
    let canonicalHost: string

    // Codeforces: plain HTTP is blocked by Cloudflare — use Playwright (+ optional cookies)
    let useCodeforcesBrowser = false
    try {
      const u = new URL(url)
      useCodeforcesBrowser = isCodeforcesHost(u.hostname)
    } catch {
      /* validate later */
    }

    if (useCodeforcesBrowser) {
      const validated = await validateUrl(url)
      canonicalHost = validated.canonicalHost
      const fetched = await fetchCodeforcesHtml(url, cookies, {
        timeoutMs: 35_000,
        waitForSelector: '.sample-test',
      })
      html = fetched.html
      finalUrl = fetched.finalUrl
    } else {
      const fetched = await safeFetch(url, {
        maxBytes: 2_000_000,
        timeoutMs: 10_000,
        maxRedirects: 3,
      })
      html = fetched.body
      finalUrl = fetched.finalUrl
      canonicalHost = fetched.canonicalHost
    }

    let samples = extractSamples(html, finalUrl, canonicalHost)

    // Resolve any referenced fields (some sites store samples in external object storage)
    if (samples.some((s) => s.input.startsWith(FETCH_PREFIX) || s.output.startsWith(FETCH_PREFIX))) {
      const resolved = await Promise.all(
        samples.map(async (s) => ({
          input: await resolveReferenced(s.input),
          output: await resolveReferenced(s.output),
        })),
      )
      samples = resolved.filter((s) => (s.input && s.input.trim()) || (s.output && s.output.trim()))
    }

    if (samples.length === 0) {
      const hint =
        useCodeforcesBrowser && !cookies
          ? ' No samples found. If Cloudflare is blocking, add Codeforces cookies in Settings and try again.'
          : useCodeforcesBrowser
            ? ' No samples found on the page. Cookies may be expired, or the problem may have no samples.'
            : ' No samples found on this page'
      res.status(200).json({
        ok: false,
        error: hint.trim(),
      } satisfies SamplesResponseBody)
      return
    }

    res.status(200).json({ ok: true, samples, host: canonicalHost } satisfies SamplesResponseBody)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown error'

    const CLOUDFLARE_SITES: Record<string, string> = {
      'spoj.com': 'SPOJ uses Cloudflare protection. Please add samples manually.',
      'dmoj.ca': 'DMOJ uses Cloudflare protection. Please add samples manually.',
      'qoj.ac': 'QOJ uses Cloudflare protection. Please add samples manually.',
    }

    let helpfulMsg = msg
    try {
      const u = new URL(url)
      const host = u.hostname.toLowerCase().replace(/^www\./, '')
      if (isCodeforcesHost(u.hostname)) {
        helpfulMsg =
          msg.includes('Playwright') || msg.includes('Cloudflare') || msg.includes('cookies')
            ? msg
            : `${msg} — For Codeforces, paste session cookies in Settings (Contest Cookies), then reload samples.`
      } else {
        for (const [domain, hint] of Object.entries(CLOUDFLARE_SITES)) {
          if (host === domain || host.endsWith('.' + domain)) {
            helpfulMsg = hint
            break
          }
        }
      }
    } catch {
      /* ignore URL parse errors */
    }

    res.status(200).json({ ok: false, error: helpfulMsg } satisfies SamplesResponseBody)
  }
})

export default router
