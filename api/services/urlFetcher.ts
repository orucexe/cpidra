// URL fetcher with SSRF protection (whitelist, HTTPS, DNS, redirect validation)
import { URL } from 'url'
import dns from 'dns/promises'
import net from 'net'
import type { LookupAddress } from 'dns'

export const ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'poj.org',
  'pintia.cn',
  'onlinejudge.org',
  'codeforces.com',
  'vjudge.net',
  'acm.timus.ru',
  'hustoj.org',
  'spoj.com',
  'acm.hdu.edu.cn',
  'lydsy.com',
  'codah.club',
  'judge.u-aizu.ac.jp',
  'lightoj.com',
  'cdoj.site',
  'ac.2333.moe',
  'acm.fzu.edu.cn',
  'acm.csu.edu.cn',
  'acm.scu.edu.cn',
  'acdream.info',
  'codechef.com',
  'openjudge.cn',
  'open.kattis.com',
  'hihocoder.com',
  'acm.hit.edu.cn',
  'acm.hrbust.edu.cn',
  'acm.mipt.ru',
  'atcoder.jp',
  'hackerrank.com',
  '51nod.com',
  'arena.topcoder.com',
  'eolymp.com',
  'nanti.jisuanke.com',
  'loj.ac',
  'uoj.ac',
  'darkbzoj.cc',
  'cpc.csgrandeur.cn',
  'dmoj.ca',
  'oph.co',
  'luogu.com.cn',
  'acmicpc.net',
  'qoj.ac',
  'cses.fi',
  'usaco.org',
  'oj.uz',
  'judge.yosupo.jp',
  'yukicoder.me',
  'oj.vnoi.info',
  'tlx.toki.id',
  'new.bzoj.org',
  'kilonova.ro',
  'szkopul.edu.pl',
  'csacademy.com',
  'ac.nowcoder.com',
  'olymp.krsu.kg',
  'codeany.org',
  // Topcoder moved its problem archive
  'archive.topcoder.com',
  // eolymp stores sample inputs/outputs as separate objects
  'eolympusercontent.com',
])

// Hosts where plain HTTP is permitted because the site doesn't serve HTTPS.
// SSRF protections (IP checks, whitelist, etc.) still apply.
const HTTP_ALLOWED_HOSTS: ReadonlySet<string> = new Set([
  'poj.org',
  'acm.hdu.edu.cn',
  'acdream.info',
  'acm.hit.edu.cn',
  'acm.hrbust.edu.cn',
  'openjudge.cn',
  'acm.csu.edu.cn',
  'acm.scu.edu.cn',
  'acm.fzu.edu.cn',
  'hihocoder.com',
  'hustoj.org',
  'cpc.csgrandeur.cn',
])

// Sites we recognize with a "www." prefix
const WWW_OPTIONAL = new Set([
  'codeforces.com',
  'codechef.com',
  'hackerrank.com',
  'luogu.com.cn',
  'csacademy.com',
  'atcoder.jp',
  'spoj.com',
  'acmicpc.net',
  'codeany.org',
  'kilonova.ro',
  'eolymp.com',
  'onlinejudge.org',
  'lightoj.com',
  'cses.fi',
  'usaco.org',
  'szkopul.edu.pl',
  'lydsy.com',
  '51nod.com',
  'acdream.info',
  'poj.org',
  'acm.timus.ru',
  'vjudge.net',
])

export type ValidatedUrl = {
  url: string
  host: string
  canonicalHost: string
}

/** Normalize host: lowercase, strip www if allowed */
function canonicalize(host: string): string {
  const lower = host.toLowerCase()
  if (lower.startsWith('www.')) {
    const stripped = lower.slice(4)
    if (WWW_OPTIONAL.has(stripped)) return stripped
  }
  return lower
}

/** Check if an IP is private/loopback/link-local/reserved */
function isPrivateIP(ip: string): boolean {
  const v4 = net.isIPv4(ip)
  const v6 = net.isIPv6(ip)
  if (!v4 && !v6) return true // unknown = unsafe

  if (v4) {
    const parts = ip.split('.').map(Number)
    const [a, b] = parts
    if (a === undefined || b === undefined) return true
    // 0.0.0.0/8
    if (a === 0) return true
    // 10.0.0.0/8
    if (a === 10) return true
    // 127.0.0.0/8 loopback
    if (a === 127) return true
    // 169.254.0.0/16 link-local
    if (a === 169 && b === 254) return true
    // 172.16.0.0/12
    if (a === 172 && b >= 16 && b <= 31) return true
    // 192.0.0.0/24, 192.0.2.0/24, 192.88.99.0/24
    if (a === 192 && (b === 0 || b === 88)) return true
    // 192.168.0.0/16
    if (a === 192 && b === 168) return true
    // 198.18.0.0/15
    if (a === 198 && (b === 18 || b === 19)) return true
    // 224.0.0.0/4 multicast, 240.0.0.0/4 reserved
    if (a >= 224) return true
    return false
  }

  // IPv6
  const lower = ip.toLowerCase()
  if (lower === '::1') return true // loopback
  if (lower === '::') return true
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true // ULA
  if (lower.startsWith('fe80:')) return true // link-local
  if (lower.startsWith('ff')) return true // multicast
  // IPv4-mapped (::ffff:x.x.x.x)
  if (lower.startsWith('::ffff:')) {
    const v4 = lower.slice(7)
    if (net.isIPv4(v4)) return isPrivateIP(v4)
  }
  return false
}

// Validate a URL: HTTPS, whitelist, public IPs only
export async function validateUrl(rawUrl: string): Promise<ValidatedUrl> {
  let u: URL
  try {
    u = new URL(rawUrl)
  } catch {
    throw new Error('Invalid URL')
  }

  if (u.protocol !== 'https:' && u.protocol !== 'http:') {
    throw new Error('Only HTTP and HTTPS URLs are allowed')
  }

  const canonical = canonicalize(u.hostname)
  if (!ALLOWED_HOSTS.has(canonical)) {
    throw new Error(`Host not in whitelist: ${u.hostname}`)
  }

  // Plain HTTP only allowed for specific legacy hosts
  if (u.protocol === 'http:' && !HTTP_ALLOWED_HOSTS.has(canonical)) {
    throw new Error(`Plain HTTP not allowed for ${u.hostname}; use HTTPS`)
  }

  if (u.username || u.password) {
    throw new Error('URLs with credentials are not allowed')
  }

  // Reject IP literals directly (host must be a domain name)
  if (net.isIP(u.hostname)) {
    throw new Error('IP literals are not allowed')
  }

  // DNS resolution - ALL resolved IPs must be public
  let addrs: LookupAddress[]
  try {
    addrs = await dns.lookup(u.hostname, { all: true, verbatim: true })
  } catch {
    throw new Error('DNS lookup failed')
  }

  if (!addrs.length) throw new Error('DNS returned no addresses')

  for (const addr of addrs) {
    if (isPrivateIP(addr.address)) {
      throw new Error('Host resolves to a private/internal IP')
    }
  }

  return {
    url: u.toString(),
    host: u.hostname,
    canonicalHost: canonical,
  }
}

// Fetch with SSRF protection, size limit, and manual redirect handling
export async function safeFetch(rawUrl: string, options: {
  maxBytes?: number
  timeoutMs?: number
  maxRedirects?: number
} = {}): Promise<{ body: string; finalUrl: string; canonicalHost: string }> {
  const maxBytes = options.maxBytes ?? 2_000_000
  const timeoutMs = options.timeoutMs ?? 10_000
  const maxRedirects = options.maxRedirects ?? 3

  let currentUrl = rawUrl
  let redirectsLeft = maxRedirects

  while (true) {
    const validated = await validateUrl(currentUrl)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    let response: Response
    try {
      response = await fetch(validated.url, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Accept-Encoding': 'identity',
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache',
        },
        credentials: 'omit',
      })
    } catch (err) {
      clearTimeout(timer)
      if ((err as Error).name === 'AbortError') throw new Error('Request timed out')
      throw new Error(`Fetch failed: ${(err as Error).message}`)
    }
    clearTimeout(timer)

    // Handle redirects manually — re-validate each hop
    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get('location')
      if (!loc) throw new Error('Redirect without Location header')
      if (redirectsLeft <= 0) throw new Error('Too many redirects')
      redirectsLeft--
      // Resolve relative URLs against current
      currentUrl = new URL(loc, validated.url).toString()
      continue
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    // Stream body with size limit
    if (!response.body) {
      const text = await response.text()
      if (text.length > maxBytes) throw new Error('Response too large')
      return { body: text, finalUrl: validated.url, canonicalHost: validated.canonicalHost }
    }

    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        total += value.byteLength
        if (total > maxBytes) {
          try { await reader.cancel() } catch { /* ignore */ }
          throw new Error('Response too large')
        }
        chunks.push(value)
      }
    }

    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)))
    const body = buf.toString('utf-8')
    return { body, finalUrl: validated.url, canonicalHost: validated.canonicalHost }
  }
}
