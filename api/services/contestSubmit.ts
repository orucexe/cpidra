// Platform-specific submission adapters (Codeforces, Vjudge)
import * as cheerio from 'cheerio'
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import { validateUrl } from './urlFetcher.js'

export type ContestProblem = { id: string; name: string; url: string }

export type SubmitParams = {
  contestUrl: string
  cookies: string
  problemId: string
  source: string
  language: string
}

export type SubmitResult = {
  ok: boolean
  submissionId?: string
  error?: string
}

export type StatusParams = {
  contestUrl: string
  cookies: string
  submissionId: string
}

export type VerdictResult = {
  ok: boolean
  verdict: string
  timeMs?: number
  memoryKb?: number
  error?: string
}

export interface ContestAdapter {
  name: string
  parseContestUrl(url: string): { contestId: string; baseUrl: string }
  fetchProblems(contestId: string, cookies: string): Promise<ContestProblem[]>
  submit(params: SubmitParams): Promise<SubmitResult>
  checkStatus(params: StatusParams): Promise<VerdictResult>
  mapLanguage(lang: string): { langId: number; name: string }
  fetchProblemStatement?(url: string, cookies: string): Promise<string>
}

const CF_LANG_MAP: Record<string, { langId: number; name: string }> = {
  'cpp17': { langId: 54, name: 'GNU G++17' },
  'cpp20': { langId: 73, name: 'GNU G++20' },
  'python3': { langId: 31, name: 'Python 3' },
  'c': { langId: 43, name: 'GNU GCC C' },
  'java': { langId: 36, name: 'Java 11' },
  'cpp': { langId: 54, name: 'GNU G++17' },
}

export const CF_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// Only keep JSESSIONID — the bare minimum that worked in V2 testing.
// Extra cookies (39ce7, X-User-Sha1, evercookie_*, 70a7c28f3de) create
// browser fingerprint mismatches that make Cloudflare MORE suspicious.
const CF_SAFE_COOKIES = new Set(['jsessionid'])

function parseCookies(
  cookieStr: string,
  domain: string,
): Array<{ name: string; value: string; domain: string; path: string }> {
  if (!cookieStr.trim()) return []
  return cookieStr
    .split(';')
    .map((pair) => {
      const [name, ...rest] = pair.trim().split('=')
      return {
        name: name?.trim() ?? '',
        value: rest.join('=').trim(),
        domain,
        path: '/',
      }
    })
    .filter((c) => {
      if (!c.name || !c.value) return false
      const lower = c.name.toLowerCase()
      // Always block Cloudflare fingerprint-bound cookies
      if (lower.startsWith('__cf') || lower === 'cf_clearance' || lower === 'cf_use_ob') return false
      // Only allow known-safe cookies — extra ones cause fingerprint mismatches
      return CF_SAFE_COOKIES.has(lower)
    })
}

async function setupStealthPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage()
  // Override webdriver detection
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
  })
  return page
}

export async function createContext(
  cookieStr: string,
): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-blink-features=AutomationControlled',
    ],
  })

  const context = await browser.newContext({
    userAgent: CF_USER_AGENT,
    viewport: { width: 1920, height: 1080 },
    locale: 'en-US',
    timezoneId: 'America/New_York',
    geolocation: { latitude: 40.7128, longitude: -74.006 },
    permissions: ['geolocation'],
  })

  if (cookieStr.trim()) {
    const cookies = parseCookies(cookieStr, '.codeforces.com')
    if (cookies.length > 0) await context.addCookies(cookies)
  }

  const page = await setupStealthPage(context)
  return { browser, context, page }
}



function isCloudflareBlocked(html: string): boolean {
  const lower = html.toLowerCase()
  return (
    lower.includes('cf-challenge') ||
    lower.includes('checking your browser') ||
    lower.includes('just a moment') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('performing security verification') ||
    lower.includes('enable javascript and cookies') ||
    lower.includes('challenge-error-text') ||
    (lower.includes('attention required') && lower.includes('cloudflare'))
  )
}

const codeforcesAdapter: ContestAdapter = {
  name: 'codeforces',

  parseContestUrl(url: string) {
    const match = url.match(/(?:www\.)?codeforces\.com\/(contest|gym)\/(\d+)/i)
    if (!match) throw new Error('Invalid Codeforces contest URL')
    const contestId = match[2]!
    const baseUrl = `https://codeforces.com/${match[1]}/${contestId}`
    return { contestId, baseUrl }
  },

  async fetchProblems(contestId: string, cookies: string) {
    const url = `https://codeforces.com/contest/${contestId}`
    await validateUrl(url)

    const { browser, page } = await createContext(cookies)

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })

      await page
        .waitForSelector('table.problems', { timeout: 15000 })
        .catch(() => {})

      const html = await page.content()

      if (isCloudflareBlocked(html)) {
        throw new Error(
          'Cloudflare challenge detected. Your cookies may be invalid or expired.',
        )
      }

      const $ = cheerio.load(html)
      const problems: ContestProblem[] = []

      $('table.problems tbody tr').each((_: number, el: any) => {
        const cells = $(el).find('td')
        if (cells.length < 2) return

        const idCell = $(cells[0]).text().trim()
        const nameLink = $(cells[1]).find('a').first()
        const name = nameLink.text().trim()
        const href = nameLink.attr('href') ?? ''

        if (idCell && name) {
          problems.push({
            id: idCell,
            name,
            url: href ? `https://codeforces.com${href}` : '',
          })
        }
      })

      if (problems.length === 0) {
        const pageText = await page.textContent('body')
        if (pageText && pageText.includes('Logout')) {
          throw new Error(
            'Contest page loaded but no problems found. The contest may not exist or has ended.',
          )
        }
        throw new Error(
          'No problems found. The contest may not exist or your cookies may be invalid.',
        )
      }

      return problems
    } finally {
      await browser.close()
    }
  },

  async submit(params: SubmitParams) {
    const { baseUrl, contestId } = this.parseContestUrl(params.contestUrl)
    const lang = this.mapLanguage(params.language)
    const problemKey = `${contestId}${params.problemId}`
    const langIdStr = '' + lang.langId

    await validateUrl(baseUrl)

    const { browser, page } = await createContext(params.cookies)

    try {
      // Try multiple submit URLs in case one is Cloudflare-blocked
      const submitUrls = [
        `https://codeforces.com/problemset/submit`,
        `https://codeforces.com/contest/${contestId}/submit`,
      ]

      let submitReady = false
      for (const url of submitUrls) {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await page.waitForTimeout(2000)

        const currentUrl = page.url()

        if (currentUrl.includes('/enter') || currentUrl.includes('login')) {
          return { ok: false, error: 'Not logged in. Please configure your Codeforces cookies in Settings.' }
        }

        // Check for Cloudflare challenge via URL or body text
        const isBlocked = currentUrl.includes('__cf_chl_rt_tk') ||
          await page.evaluate(() => {
            const text = document.body?.innerText?.toLowerCase() || ''
            return text.includes('just a moment') || text.includes('performing security verification')
          })
        if (isBlocked) continue

        const formExists = await page.$('input[name="submittedProblemCode"]')
        if (formExists) {
          submitReady = true
          break
        }
      }

      if (!submitReady) {
        return { ok: false, error: 'Could not load the Codeforces submit page. Try refreshing your cookies in Settings.' }
      }

      // Type the problem code character by character (for CF's React form)
      await page.click('input[name="submittedProblemCode"]')
      for (const char of problemKey) {
        await page.type('input[name="submittedProblemCode"]', char, { delay: 40 + Math.random() * 40 })
      }
      await page.waitForTimeout(2000)

      // Select language
      await page.selectOption('select[name="programTypeId"]', langIdStr)

      // Fill source code via ACE editor API
      const sourceOk = await page.evaluate((src) => {
        const aceEl = document.querySelector('.ace_editor')
        if (aceEl) {
          const editor = (window as any).ace?.edit?.(aceEl)
            || (aceEl as any).env?.editor
            || (aceEl as any).editor
          if (editor?.setValue) {
            editor.setValue(src, -1)
            return true
          }
        }
        // Fallback: ACE hidden textarea
        const aceInput = document.querySelector('.ace_text-input') as HTMLTextAreaElement | null
        if (aceInput) {
          const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set
          if (setter) setter.call(aceInput, src)
          else aceInput.value = src
          aceInput.dispatchEvent(new Event('input', { bubbles: true }))
          return true
        }
        return false
      }, params.source)

      if (!sourceOk) {
        return { ok: false, error: 'Could not fill source code in the editor.' }
      }

      // Click the submit button
      await page.click('#singlePageSubmitButton')
      await page.waitForTimeout(6000)

      const urlAfterClick = page.url()
      const pageTitle = await page.title()

      // If Cloudflare blocked the redirect, try navigating to /my directly
      if (pageTitle.toLowerCase().includes('just a moment')) {
        const myUrl = `https://codeforces.com/contest/${contestId}/my`
        await page.goto(myUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {})
        await page.waitForTimeout(3000)

        if ((await page.title()).toLowerCase().includes('just a moment')) {
          return { ok: false, error: 'Cloudflare is blocking the submission. Try refreshing your cookies in Settings.' }
        }
      }

      // Try to extract a submission ID
      const subId = await extractSubmissionId(page)
      if (subId) {
        return { ok: true, submissionId: subId }
      }

      // Navigate to /my and try again
      const myUrl = `https://codeforces.com/contest/${contestId}/my`
      await page.goto(myUrl, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {})
      await page.waitForTimeout(3000)

      const subId2 = await extractSubmissionId(page)
      if (subId2) {
        return { ok: true, submissionId: subId2 }
      }

      // Check for success/duplicate messages
      const bodyText = await page.evaluate(() => document.body?.innerText || '')
      if (bodyText.includes('exactly the same code') || bodyText.includes('submitted successfully')) {
        const html = await page.content()
        const dupMatch = html.match(/status\/(\d+)/)
        if (dupMatch) {
          return { ok: true, submissionId: dupMatch[1]! }
        }
        return { ok: true, submissionId: 'unknown' }
      }

      return { ok: false, error: 'Could not verify the submission on Codeforces.' }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      try { await browser.close() } catch { /* ignore */ }
    }
  },

  async checkStatus(params: StatusParams) {
    const { baseUrl } = this.parseContestUrl(params.contestUrl)

    await validateUrl(baseUrl)

    const { browser, page } = await createContext(params.cookies)

    try {
      const statusUrl = `${baseUrl}/status/mine`
      await page.goto(statusUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })

      const html = await page.content()

      if (isCloudflareBlocked(html)) {
        return { ok: false, error: 'Cloudflare challenge', verdict: 'Error' }
      }

      if (page.url().includes('/enter') || page.url().includes('login')) {
        return { ok: false, error: 'Not logged in', verdict: 'Error' }
      }

      const row = await page.$(
        `tr[data-submission-id="${params.submissionId}"]`,
      )
      if (row) {
        const verdictEl = await row.$('.verdict-cell, .judging-cell')
        if (verdictEl) {
          const verdict = (await verdictEl.textContent()) ?? ''
          return parseVerdict(verdict.trim())
        }
      }

      const link = await page.$(
        `a[href*="/status/${params.submissionId}"]`,
      )
      if (link) {
        const parentRow = await link.evaluateHandle((el) =>
          el.closest('tr'),
        )
        const verdictEl = await parentRow.$('.verdict-cell')
        if (verdictEl) {
          const verdict = (await verdictEl.textContent()) ?? ''
          return parseVerdict(verdict.trim())
        }
      }

      return { ok: true, verdict: 'In queue' }
    } catch (err) {
      return { ok: false, error: (err as Error).message, verdict: 'Error' }
    } finally {
      await browser.close()
    }
  },

  mapLanguage(lang: string) {
    return CF_LANG_MAP[lang] ?? CF_LANG_MAP['cpp17']!
  },

  async fetchProblemStatement(url: string, cookies: string) {
    await validateUrl(url)

    const { browser, page } = await createContext(cookies)

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })

      await page
        .waitForSelector('.problem-statement', { timeout: 12000 })
        .catch(() => {})

      const html = await page.content()

      if (isCloudflareBlocked(html)) {
        throw new Error(
          'Cloudflare challenge. Your cookies may be invalid or expired.',
        )
      }

      const $ = cheerio.load(html)
      const statement = $('.problem-statement')

      if (!statement.length) {
        throw new Error('Problem statement not found on this page.')
      }

      statement.find('script, style').remove()

      return statement.html() || ''
    } finally {
      try { await browser.close() } catch { /* ignore */ }
    }
  },
}

// ─── Vjudge adapter ────────────────────────────────────────────────

const VJ_LANG_MAP: Record<string, { langId: number; name: string }> = {
  'cpp17': { langId: 2, name: 'GNU G++17' },
  'cpp20': { langId: 2, name: 'GNU G++20' },
  'python3': { langId: 5, name: 'Python 3' },
  'c': { langId: 1, name: 'GNU GCC C' },
  'java': { langId: 3, name: 'Java 11' },
  'cpp': { langId: 2, name: 'GNU G++17' },
}

const vjudgeAdapter: ContestAdapter = {
  name: 'vjudge',

  parseContestUrl(url: string) {
    const match = url.match(/(?:www\.)?vjudge\.net\/contest\/(\d+)/i)
    if (!match) throw new Error('Invalid Vjudge contest URL')
    const contestId = match[2]!
    const baseUrl = `https://vjudge.net/contest/${contestId}`
    return { contestId, baseUrl }
  },

  async fetchProblems(contestId: string, cookies: string) {
    const url = `https://vjudge.net/contest/${contestId}`

    const { browser, page } = await createContextVj(cookies)

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForTimeout(2000)

      const html = await page.content()
      const $ = cheerio.load(html)

      const problems: ContestProblem[] = []

      $('#problemList tbody tr, .table-problems tbody tr, .contest-problems tbody tr, table tbody tr').each((_: number, el: any) => {
        const cells = $(el).find('td')
        if (cells.length < 2) return

        const idCell = $(cells[0]).text().trim()
        if (!idCell || idCell.length > 3) return

        const link = $(cells[1]).find('a').first()
        const name = link.text().trim() || $(cells[1]).text().trim()
        const href = link.attr('href') ?? ''

        if (idCell && name) {
          problems.push({
            id: idCell,
            name,
            url: href
              ? href.startsWith('http')
                ? href
                : `https://vjudge.net${href}`
              : `https://vjudge.net/contest/${contestId}#problem/${idCell}`,
          })
        }
      })

      if (problems.length === 0) {
        const scripts = $('script')
        scripts.each((_: number, el: any) => {
          const text = $(el).html() || ''
          if (text.includes('contestProblems') || text.includes('problemList')) {
            try {
              const matches = text.match(/"id"\s*:\s*"([A-Z])"[^}]*"title"\s*:\s*"([^"]+)"/g)
              if (matches) {
                for (const m of matches) {
                  const idMatch = m.match(/"id"\s*:\s*"([A-Z])"/)
                  const titleMatch = m.match(/"title"\s*:\s*"([^"]+)"/)
                  if (idMatch && titleMatch) {
                    problems.push({
                      id: idMatch[1]!,
                      name: titleMatch[1]!,
                      url: `https://vjudge.net/contest/${contestId}#problem/${idMatch[1]!}`,
                    })
                  }
                }
              }
            } catch { /* ignore */ }
          }
        })
      }

      if (problems.length === 0) {
        throw new Error(
          'No problems found on this contest page. The contest may not exist or has ended.',
        )
      }

      return problems
    } finally {
      await browser.close()
    }
  },

  async submit(params: SubmitParams) {
    const { baseUrl, contestId } = this.parseContestUrl(params.contestUrl)

    const { browser, page } = await createContextVj(params.cookies)

    try {
      await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForTimeout(1500)

      const submitUrl = `${baseUrl}/submit`

      await page.goto(submitUrl, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(async () => {
        await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await page.waitForTimeout(1000)

        const submitSelectors = [
          `a[href*="submit"][href*="${params.problemId}"]`,
          `a[href*="${contestId}/submit"]`,
          'a:has(span:contains("Submit"))',
          'button:contains("Submit")',
          '.submit-link',
          '#submitBtn',
        ]
        for (const sel of submitSelectors) {
          const btn = await page.$(sel).catch(() => null)
          if (btn) {
            await btn.click().catch(() => {})
            await page.waitForTimeout(1500)
            break
          }
        }
      })

      await page.waitForTimeout(1000)

      const problemSelectors = ['select[name="problemNum"]', '#problemNum', 'select[name="problemId"]']
      for (const sel of problemSelectors) {
        try {
          await page.selectOption(sel, params.problemId, { timeout: 3000 })
          break
        } catch { /* try next */ }
      }

      const langIdStr = '' + this.mapLanguage(params.language).langId
      const langSelectors = ['select[name="language"]', '#language', 'select[name="lang"]']
      for (const sel of langSelectors) {
        try {
          await page.selectOption(sel, langIdStr, { timeout: 3000 })
          break
        } catch { /* try next */ }
      }

      // Fill source code
      const sourceFilled = await page.evaluate((src: string) => {
        const textareaSelectors = [
          'textarea[name="source"]',
          'textarea#source',
          '.submit-code textarea',
          'textarea',
        ]
        for (const sel of textareaSelectors) {
          const ta = document.querySelector(sel) as HTMLTextAreaElement | null
          if (ta) {
            const nativeSetter = Object.getOwnPropertyDescriptor(
              window.HTMLTextAreaElement.prototype, 'value'
            )?.set
            if (nativeSetter) {
              nativeSetter.call(ta, src)
            } else {
              ta.value = src
            }
            ta.dispatchEvent(new Event('input', { bubbles: true }))
            ta.dispatchEvent(new Event('change', { bubbles: true }))
            return true
          }
        }

        const cm = document.querySelector('.CodeMirror')
        if (cm) {
          const cmInstance = (cm as any).CodeMirror
          if (cmInstance) {
            cmInstance.setValue(src)
            return true
          }
        }

        return false
      }, params.source)

      if (!sourceFilled) {
        const textarea = await page.$('textarea')
        if (textarea) {
          await textarea.click()
          await page.waitForTimeout(200)
          await textarea.fill(params.source)
        } else {
          return { ok: false, error: 'Could not find source code editor on the page.' }
        }
      }

      // Submit
      const submitBtnSelectors = [
        'input[type="submit"]',
        'button[type="submit"]',
        'button:contains("Submit")',
        '#submitBtn',
        '.submit-btn',
      ]
      let submitClicked = false
      for (const sel of submitBtnSelectors) {
        try {
          await page.click(sel, { timeout: 5000 })
          submitClicked = true
          break
        } catch { /* try next */ }
      }

      if (!submitClicked) {
        return { ok: false, error: 'Could not find submit button on the page.' }
      }

      await page.waitForTimeout(3000)
      await page.waitForLoadState('domcontentloaded').catch(() => {})

      const finalUrl = page.url()
      const finalHtml = await page.content()

      const runIdMatch = finalHtml.match(/runId[\s=:]+(\d+)/i)
      if (runIdMatch) {
        return { ok: true, submissionId: runIdMatch[1]! }
      }

      const urlRunIdMatch = finalUrl.match(/runId=(\d+)/) || finalUrl.match(/\/(\d+)$/)
      if (urlRunIdMatch) {
        return { ok: true, submissionId: urlRunIdMatch[1]! }
      }

      if (finalUrl.includes('/status')) {
        return { ok: true, submissionId: 'unknown' }
      }

      if (finalUrl.includes('/contest')) {
        const successMsg = await page.evaluate(() => {
          const el = document.querySelector('.alert-success, .alert-info, .alert.alert-success')
          return el?.textContent?.trim() || ''
        })
        if (successMsg) {
          const allLinks = await page.$$eval('a', (links) =>
            links.map((l) => (l as HTMLAnchorElement).href || ''),
          )
          for (const link of allLinks) {
            const m = link.match(/runId=(\d+)/)
            if (m) return { ok: true, submissionId: m[1]! }
          }
          return { ok: true, submissionId: 'unknown' }
        }
      }

      const errorText = await page.evaluate(() => {
        const el = document.querySelector('.alert-danger, .alert-error, .error, .alert.alert-danger')
        return el?.textContent?.trim() || ''
      })
      if (errorText) {
        return { ok: false, error: errorText }
      }

      return { ok: true, submissionId: 'unknown' }
    } catch (err) {
      return { ok: false, error: (err as Error).message }
    } finally {
      try { await browser.close() } catch { /* ignore */ }
    }
  },

  async checkStatus(params: StatusParams) {
    const { baseUrl, contestId } = this.parseContestUrl(params.contestUrl)

    const { browser, page } = await createContextVj(params.cookies)

    try {
      const statusUrl = `${baseUrl}/status`
      await page.goto(statusUrl, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForTimeout(2000)

      const html = await page.content()
      const $ = cheerio.load(html)

      const rows = $('table tbody tr, .status-table tbody tr')
      for (let i = 0; i < rows.length; i++) {
        const row = $(rows[i]!)
        const cells = row.find('td')

        const runIdLink = row.find('a[href*="runId"]')
        const rowText = row.text()

        if (params.submissionId !== 'unknown') {
          const hasRunId = runIdLink.length > 0 && (
            runIdLink.attr('href')?.includes(params.submissionId) ||
            rowText.includes(params.submissionId)
          )
          if (!hasRunId && !rowText.includes(params.submissionId)) continue
        }

        const verdictCell = row.find('.verdict-cell, .status-cell, td:nth-child(4)')
        if (verdictCell.length) {
          const verdictText = verdictCell.text().trim()
          if (verdictText) {
            return parseVjVerdict(verdictText)
          }
        }

        const statusWords = ['Accepted', 'Wrong Answer', 'Compile Error', 'Runtime Error', 'Time Limit', 'Memory Limit', 'Queuing', 'Judging']
        for (const word of statusWords) {
          if (rowText.includes(word)) {
            return parseVjVerdict(word)
          }
        }
      }

      const apiUrl = `${baseUrl}/status/data?page=1&pageSize=20`
      try {
        const response = await page.evaluate(async (url) => {
          const res = await fetch(url)
          return res.json()
        }, apiUrl)

        if (response?.data && Array.isArray(response.data)) {
          for (const sub of response.data) {
            if (params.submissionId === 'unknown' || String(sub.runId).includes(params.submissionId)) {
              const status = sub.status || sub.statusCanonical || ''
              return parseVjVerdict(status)
            }
          }
        }
      } catch { /* API fetch failed */ }

      return { ok: true, verdict: 'In queue' }
    } catch (err) {
      return { ok: false, error: (err as Error).message, verdict: 'Error' }
    } finally {
      await browser.close()
    }
  },

  mapLanguage(lang: string) {
    return VJ_LANG_MAP[lang] ?? VJ_LANG_MAP['cpp17']!
  },

  async fetchProblemStatement(url: string, cookies: string) {
    const { browser, page } = await createContextVj(cookies)

    try {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForSelector('.problem-statement, .panel-body, .description', { timeout: 10000 }).catch(() => {})

      const html = await page.content()
      const $ = cheerio.load(html)

      const selectors = [
        '.problem-statement',
        '.problem-description',
        '.panel-body',
        '.description',
        '#problem-detail',
        '.markdown-body',
      ]
      for (const sel of selectors) {
        const el = $(sel)
        if (el.length) {
          el.find('script, style').remove()
          return el.html() || ''
        }
      }

      throw new Error('Problem statement not found on this page.')
    } finally {
      await browser.close()
    }
  },
}

async function createContextVj(
  cookieStr: string,
): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  })

  const context = await browser.newContext({ userAgent: CF_USER_AGENT })

  if (cookieStr.trim()) {
    const cookies = parseCookies(cookieStr, '.vjudge.net')
    if (cookies.length > 0) await context.addCookies(cookies)
  }

  const page = await context.newPage()
  return { browser, context, page }
}

/** Extract a submission ID from the current page. */
async function extractSubmissionId(page: Page): Promise<string | null> {
  return await page.evaluate(() => {
    // data-submission-id attribute (most reliable)
    const rows = document.querySelectorAll('[data-submission-id]')
    if (rows.length > 0) return rows[0].getAttribute('data-submission-id')

    // Links with /status/ pattern
    const links = document.querySelectorAll('a[href*="/status/"]')
    for (const link of links) {
      const m = link.getAttribute('href')?.match(/\/status\/(\d+)/)
      if (m) return m[1]
    }

    // runId in URL params
    const m = window.location.href.match(/runId=(\d+)/)
    if (m) return m[1]

    return null
  })
}

function parseVjVerdict(v: string): VerdictResult {
  const text = v.toLowerCase().trim()

  if (text.includes('accepted') || text === 'ac' || text.includes('1')) {
    return { ok: true, verdict: 'Accepted' }
  }
  if (text.includes('wrong answer') || text === 'wa' || text.includes('3')) {
    return { ok: true, verdict: 'Wrong Answer' }
  }
  if (text.includes('presentation error') || text === 'pe' || text.includes('2')) {
    return { ok: true, verdict: 'Presentation Error' }
  }
  if (text.includes('time limit') || text === 'tle' || text.includes('4')) {
    return { ok: true, verdict: 'Time Limit Exceeded' }
  }
  if (text.includes('memory limit') || text === 'mle' || text.includes('5')) {
    return { ok: true, verdict: 'Memory Limit Exceeded' }
  }
  if (text.includes('output limit') || text === 'ole' || text.includes('6')) {
    return { ok: true, verdict: 'Output Limit Exceeded' }
  }
  if (text.includes('runtime error') || text === 're' || text.includes('7')) {
    return { ok: true, verdict: 'Runtime Error' }
  }
  if (text.includes('compile error') || text === 'ce' || text.includes('8')) {
    return { ok: true, verdict: 'Compilation Error' }
  }
  if (text.includes('unknown error') || text.includes('9')) {
    return { ok: true, verdict: 'Unknown Error' }
  }
  if (text.includes('submit error') || text.includes('10')) {
    return { ok: true, verdict: 'Submit Error' }
  }
  if (
    text.includes('queuing') ||
    text.includes('judging') ||
    text.includes('queue') ||
    text.includes('pending') ||
    text.includes('running') ||
    text.includes('11')
  ) {
    return { ok: true, verdict: 'In queue' }
  }

  return { ok: true, verdict: v || 'Unknown' }
}

function parseVerdict(verdict: string): VerdictResult {
  const v = verdict.toLowerCase().trim()

  if (v.includes('accepted') || v === 'ok') {
    return { ok: true, verdict: 'Accepted' }
  }
  if (v.includes('wrong answer')) {
    return { ok: true, verdict: 'Wrong Answer' }
  }
  if (v.includes('time limit') || v === 'tl') {
    return { ok: true, verdict: 'Time Limit Exceeded' }
  }
  if (v.includes('memory limit') || v === 'ml') {
    return { ok: true, verdict: 'Memory Limit Exceeded' }
  }
  if (v.includes('runtime error') || v === 're') {
    return { ok: true, verdict: 'Runtime Error' }
  }
  if (v.includes('compilation error') || v === 'ce') {
    return { ok: true, verdict: 'Compilation Error' }
  }
  if (v.includes('presentation error') || v === 'pe') {
    return { ok: true, verdict: 'Presentation Error' }
  }
  if (
    v.includes('queue') ||
    v.includes('pending') ||
    v.includes('running') ||
    v.includes('judging')
  ) {
    return { ok: true, verdict: 'In queue' }
  }

  return { ok: true, verdict: verdict || 'Unknown' }
}

const ADAPTERS: Record<string, ContestAdapter> = {
  codeforces: codeforcesAdapter,
  vjudge: vjudgeAdapter,
}

export function getAdapter(platform: string): ContestAdapter {
  const adapter = ADAPTERS[platform]
  if (!adapter) throw new Error(`Unsupported platform: ${platform}`)
  return adapter
}

export function detectPlatform(url: string): string {
  if (/codeforces\.com/i.test(url)) return 'codeforces'
  if (/vjudge\.net/i.test(url)) return 'vjudge'
  if (/atcoder\.jp/i.test(url)) return 'atcoder'
  if (/eolymp\.com/i.test(url)) return 'eolymp'
  throw new Error('Could not detect platform from URL')
}
