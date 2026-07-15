// Fetch Codeforces HTML via Playwright
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright'
import path from 'path'
import { fileURLToPath } from 'url'
import { validateUrl } from './urlFetcher.js'

const CF_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

// Ensure browsers resolve from project .playwright (installed via: npx playwright install chromium)
const PROJECT_PLAYWRIGHT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.playwright')
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = PROJECT_PLAYWRIGHT
}

export function isCodeforcesHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '')
  return host === 'codeforces.com' || host.endsWith('.codeforces.com')
}

export function parseCodeforcesCookies(
  cookieStr: string,
): Array<{ name: string; value: string; domain: string; path: string }> {
  if (!cookieStr.trim()) return []
  return cookieStr
    .split(';')
    .map((pair) => {
      const [name, ...rest] = pair.trim().split('=')
      return {
        name: name?.trim() ?? '',
        value: rest.join('=').trim(),
        domain: '.codeforces.com',
        path: '/',
      }
    })
    .filter((c) => c.name && c.value)
}

export async function createCodeforcesContext(cookies: string): Promise<{
  browser: Browser
  context: BrowserContext
  page: Page
}> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  })

  const context = await browser.newContext({
    userAgent: CF_USER_AGENT,
  })

  const parsed = parseCodeforcesCookies(cookies)
  if (parsed.length > 0) {
    await context.addCookies(parsed)
  }

  const page = await context.newPage()
  return { browser, context, page }
}

function isCloudflareChallenge(html: string): boolean {
  const lower = html.toLowerCase()
  return (
    lower.includes('cf-challenge') ||
    lower.includes('checking your browser') ||
    lower.includes('just a moment') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('attention required') && lower.includes('cloudflare')
  )
}

// Load a Codeforces page and return HTML + final URL
export async function fetchCodeforcesHtml(
  rawUrl: string,
  cookies: string = '',
  options: { timeoutMs?: number; waitForSelector?: string } = {},
): Promise<{ html: string; finalUrl: string }> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const waitForSelector = options.waitForSelector ?? '.sample-test'

  const validated = await validateUrl(rawUrl)
  if (!isCodeforcesHost(validated.host)) {
    throw new Error('Not a Codeforces URL')
  }

  let browser: Browser | null = null
  try {
    const created = await createCodeforcesContext(cookies)
    browser = created.browser
    const { page } = created

    await page.goto(validated.url, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })

    // Brief settle time for client-side challenges, then wait for samples when present
    await new Promise((r) => setTimeout(r, 800))
    if (waitForSelector) {
      await page.waitForSelector(waitForSelector, { timeout: 12_000 }).catch(() => {})
    }

    const finalUrl = page.url()
    const html = await page.content()

    if (isCloudflareChallenge(html)) {
      throw new Error(
        'Cloudflare blocked the request. Paste fresh Codeforces cookies in Settings (F12 → Application → Cookies) and try again.',
      )
    }

    return { html, finalUrl }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (msg.includes("Executable doesn't exist") || msg.includes('playwright')) {
      throw new Error(
        'Playwright browser is not installed. Run the following command in the project root:\n' +
        '  PLAYWRIGHT_BROWSERS_PATH="$(pwd)/.playwright" npx playwright install chromium\n' +
        'Or globally: npx playwright install chromium',
      )
    }
    throw err instanceof Error ? err : new Error(msg)
  } finally {
    if (browser) {
      try {
        await browser.close()
      } catch {
        /* ignore */
      }
    }
  }
}
