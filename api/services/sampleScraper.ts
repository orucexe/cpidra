// Sample extractors for CP problem pages
import * as cheerio from 'cheerio'

export type Sample = { input: string; output: string }

type CheerioAPI = cheerio.CheerioAPI
type AnyCheerio = cheerio.Cheerio<any>

type Scraper = (html: string, url: URL) => Sample[]

/** Normalize text extracted from <pre>: unify line endings, strip trailing whitespace */
function normalize(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '')
}

function rawText($el: AnyCheerio): string {
  return normalize($el.text())
}

/** Pair alternating non-empty pre/code blocks */
function pairAlternating(blocks: string[]): Sample[] {
  const filtered = blocks
    .map((b) => normalize(b))
    .filter((b) => b.length > 0 && b.length < 20_000)
  const samples: Sample[] = []
  for (let i = 0; i + 1 < filtered.length; i += 2) {
    samples.push({ input: filtered[i]!, output: filtered[i + 1]! })
  }
  return samples
}

/** Regex patterns (English + common translations) */
const INPUT_LABEL_RE = /\b(sample\s*input|example\s*input|input\s*sample|input\s*example|input\s*\d+|input\s*[:：]|input|giriş|入力例|输入样例|输入|输入数据|입력|ввод|entrada|ingresso|ulaz)\b/i
const OUTPUT_LABEL_RE = /\b(sample\s*output|example\s*output|output\s*sample|output\s*example|output\s*\d+|output\s*[:：]|output|çıkış|出力例|输出样例|输出|输出数据|출력|вывод|salida|uscita|izlaz)\b/i

// Generic fallback: pair pre/code blocks near headings, or alternate pre tags
function genericScrape(html: string): Sample[] {
  const $ = cheerio.load(html)
  const samples: Sample[] = []

  type Labeled = { kind: 'input' | 'output'; text: string; order: number }
  const labeled: Labeled[] = []
  let order = 0

  // Look at every pre/code that is not inside a code-block with unrelated content
  $('pre, code').each((_: number, el: any) => {
    const $el = $(el)
    const text = rawText($el)
    if (!text) return
    // Skip very long or very short blocks
    if (text.length > 15_000 || text.length < 1) return

    // Try to find a label in a nearby preceding element (heading, bold, paragraph)
    let label = ''
    const prev = $el.prev('h1, h2, h3, h4, h5, h6, b, strong, p, div, span')
    if (prev.length) label = prev.text().trim()

    if (!label) {
      // Check 2 levels of ancestors for a label in their heading children
      let parent = $el.parent()
      for (let level = 0; level < 2 && parent.length; level++) {
        const candidate = parent.children('h1, h2, h3, h4, h5, h6, b, strong').first().text().trim()
        if (candidate) { label = candidate; break }
        // Look at previous siblings of parent
        let node = parent.prev()
        for (let steps = 0; steps < 3 && node.length; steps++) {
          const t = node.text().trim()
          if (t && (INPUT_LABEL_RE.test(t) || OUTPUT_LABEL_RE.test(t))) { label = t; break }
          node = node.prev()
        }
        if (label) break
        parent = parent.parent()
      }
    }

    if (!label) return

    if (INPUT_LABEL_RE.test(label) && !OUTPUT_LABEL_RE.test(label)) {
      labeled.push({ kind: 'input', text, order: order++ })
    } else if (OUTPUT_LABEL_RE.test(label)) {
      labeled.push({ kind: 'output', text, order: order++ })
    }
  })

  if (labeled.length >= 2) {
    labeled.sort((a, b) => a.order - b.order)
    for (let i = 0; i < labeled.length; i++) {
      if (labeled[i]!.kind === 'input') {
        for (let j = i + 1; j < labeled.length; j++) {
          if (labeled[j]!.kind === 'output') {
            samples.push({ input: labeled[i]!.text, output: labeled[j]!.text })
            i = j
            break
          }
        }
      }
    }
    if (samples.length > 0) return samples
  }

  // Fallback: alternating pre tags
  const pres = $('pre').toArray().map((el: any) => rawText($(el)))
  return pairAlternating(pres)
}

// ------- Site-specific scrapers -------

/** Codeforces: protected by Cloudflare, cannot be scraped server-side.
 *  Return a special sentinel that the route handler will convert to a helpful error. */
const codeforcesScraper: Scraper = (html) => {
  // If by some miracle we got past Cloudflare, parse normally
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  $('.sample-test').each((_: number, el: any) => {
    const $el = $(el)
    const inputs = $el.find('.input pre').toArray()
    const outputs = $el.find('.output pre').toArray()
    for (let i = 0; i < Math.min(inputs.length, outputs.length); i++) {
      const toText = (node: any): string => {
        const $n = $(node)
        const divs = $n.find('div')
        if (divs.length) return divs.map((_: number, d: any) => $(d).text()).get().join('\n')
        return $n.text()
      }
      samples.push({
        input: normalize(toText(inputs[i])),
        output: normalize(toText(outputs[i])),
      })
    }
  })
  return samples.length > 0 ? samples : genericScrape(html)
}

/** AtCoder: h3 "Sample Input N" followed by <pre> */
const atcoderScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  const section = $('.lang-en').length ? $('.lang-en').first() : $('body')
  const inputs: string[] = []
  const outputs: string[] = []
  section.find('h3, h4').each((_: number, h: any) => {
    const heading = $(h).text().trim()
    const pre = $(h).nextAll('pre').first()
    if (!pre.length) return
    if (/Sample Input|入力例/i.test(heading)) inputs.push(rawText(pre))
    else if (/Sample Output|出力例/i.test(heading)) outputs.push(rawText(pre))
  })
  for (let i = 0; i < Math.min(inputs.length, outputs.length); i++) {
    samples.push({ input: inputs[i]!, output: outputs[i]! })
  }
  return samples.length > 0 ? samples : genericScrape(html)
}

/** CodeChef: heuristic pairing */
const codechefScraper: Scraper = (html) => genericScrape(html)

/** Baekjoon / acmicpc.net: id="sample-input-N" / "sample-output-N" */
const baekjoonScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  for (let i = 1; i < 30; i++) {
    const inp = $(`#sample-input-${i}`)
    const out = $(`#sample-output-${i}`)
    if (!inp.length || !out.length) break
    samples.push({ input: rawText(inp), output: rawText(out) })
  }
  return samples
}

/** CSES: alternating code blocks */
const csesScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const codes = $('code').toArray().map((el: any) => rawText($(el))).filter((s: string) => s.length > 0 && s.length < 20_000)
  return pairAlternating(codes)
}

/** Kattis: table.sample with two <pre> per row */
const kattisScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  $('table.sample').each((_: number, table: any) => {
    const pres = $(table).find('pre')
    if (pres.length >= 2) {
      samples.push({ input: rawText($(pres[0]!)), output: rawText($(pres[1]!)) })
    }
  })
  return samples
}

/** USACO: pre.in and pre.out */
const usacoScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  const ins = $('pre.in').toArray()
  const outs = $('pre.out').toArray()
  for (let i = 0; i < Math.min(ins.length, outs.length); i++) {
    samples.push({ input: rawText($(ins[i]!)), output: rawText($(outs[i]!)) })
  }
  return samples.length > 0 ? samples : genericScrape(html)
}

/** Luogu: SSR data in <script id="lentille-context"> JSON */
const luoguScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  // Preferred: parse JSON from <script id="lentille-context">
  const scriptContent = $('script#lentille-context').text()
  if (scriptContent) {
    try {
      const data = JSON.parse(scriptContent)
      const arr = data?.data?.problem?.samples
      if (Array.isArray(arr)) {
        for (const pair of arr) {
          if (Array.isArray(pair) && pair.length >= 2) {
            const inp = typeof pair[0] === 'string' ? pair[0] : ''
            const out = typeof pair[1] === 'string' ? pair[1] : ''
            if (inp && out) samples.push({ input: normalize(inp), output: normalize(out) })
          }
        }
      }
    } catch { /* fall through */ }
  }
  if (samples.length) return samples

  // Fallback: alternating pre tags
  const pres = $('pre').toArray().map((el: any) => rawText($(el)))
  const paired = pairAlternating(pres)
  if (paired.length) return paired
  return genericScrape(html)
}

/** SPOJ: single pre with Input:/Output: pattern */
const spojScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  const pres = $('pre').toArray().map((el: any) => rawText($(el)))
  for (const p of pres) {
    const m = p.match(/Input:?\s*\n([\s\S]*?)\n\s*Output:?\s*\n([\s\S]*?)$/i)
    if (m) samples.push({ input: normalize(m[1]!), output: normalize(m[2]!) })
  }
  if (samples.length) return samples
  return genericScrape(html)
}

/** HDU: heuristic pairing with labels nearby */
const hduScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  // HDU uses div.panel_content alternating for sample input/output
  const panels = $('.panel_content, pre').toArray().map((el: any) => rawText($(el)))
  const paired = pairAlternating(panels)
  if (paired.length) return paired
  return genericScrape(html)
}

/** POJ: pre with class "sio" (sample input output) or alternating pre */
const pojScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const pres = $('pre.sio, pre').toArray().map((el: any) => rawText($(el)))
  return pairAlternating(pres).slice(0, 10).length > 0 ? pairAlternating(pres) : genericScrape(html)
}

/** UVa Online Judge: example table */
const uvaScraper: Scraper = (html) => genericScrape(html)

/** Timus: pre class "intable" pairs */
const timusScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  const pres = $('pre').toArray().map((el: any) => rawText($(el)))
  return pairAlternating(pres).length ? pairAlternating(pres) : genericScrape(html)
}

/** HackerRank: generic */
const hackerrankScraper: Scraper = (html) => genericScrape(html)

/** Topcoder Arena: generic */
const topcoderScraper: Scraper = (html) => genericScrape(html)

/** eolymp: parses Next.js RSC chunks for problem examples and references */
const eolympScraper: Scraper = (html) => {
  const $ = cheerio.load(html)

  // Find all __next_f.push chunks in script tags and concat their string payloads
  let joined = ''
  $('script').each((_: number, el: any) => {
    const t = $(el).html() ?? ''
    if (t.includes('__next_f.push')) {
      const re = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g
      let m: RegExpExecArray | null
      while ((m = re.exec(t)) !== null) {
        try {
          const chunk = JSON.parse(`"${m[1]!}"`)
          joined += chunk
        } catch { /* ignore malformed */ }
      }
    }
  })

  const inlineInputs: string[] = []
  const inlineOutputs: string[] = []
  const inputRefs: string[] = []
  const outputRefs: string[] = []

  if (joined) {
    // Inline examples: "examples":[{"__typename":"ProblemTest","id":"...","input":{"__typename":"KeeperObject","data":"..."}}]
    // Parse each example object one at a time to keep input/output pairing correct.
    const inputRe = /"input":\s*\{[^}]*?"data":"((?:[^"\\]|\\.)*)"/g
    const outputRe = /"output":\s*\{[^}]*?"data":"((?:[^"\\]|\\.)*)"/g
    let im: RegExpExecArray | null
    while ((im = inputRe.exec(joined)) !== null) {
      try { inlineInputs.push(JSON.parse(`"${im[1]!}"`)) } catch { /* skip */ }
    }
    let om: RegExpExecArray | null
    while ((om = outputRe.exec(joined)) !== null) {
      try { inlineOutputs.push(JSON.parse(`"${om[1]!}"`)) } catch { /* skip */ }
    }

    // Reference URLs for input/output objects stored in external object storage.
    // The problem-example-hint nodes look like:
    //   {"type":"problem-example-hint","attr":{"index":"1","input-ref":"...","output-ref":"..."}}
    // We parse them in order so index aligns with the sample number.
    const hintRe = /"type":"problem-example-hint"[^}]*?"attr":\s*\{([^}]*)\}/g
    let hm: RegExpExecArray | null
    while ((hm = hintRe.exec(joined)) !== null) {
      const attrs = hm[1]!
      const iMatch = /"input-ref":"((?:[^"\\]|\\.)*)"/.exec(attrs)
      const oMatch = /"output-ref":"((?:[^"\\]|\\.)*)"/.exec(attrs)
      try {
        inputRefs.push(iMatch ? JSON.parse(`"${iMatch[1]!}"`) : '')
        outputRefs.push(oMatch ? JSON.parse(`"${oMatch[1]!}"`) : '')
      } catch { /* skip */ }
    }
  }

  // Build samples, preferring inline data but falling back to refs for missing fields.
  const total = Math.max(inlineInputs.length, inlineOutputs.length, inputRefs.length, outputRefs.length)
  const samples: Sample[] = []
  for (let i = 0; i < total; i++) {
    const inp = inlineInputs[i] ?? ''
    const out = inlineOutputs[i] ?? ''
    const inpRef = inputRefs[i] ?? ''
    const outRef = outputRefs[i] ?? ''

    // Prefer inline; use __FETCH__ sentinel when only a ref is available.
    const input = inp ? normalize(inp) : (inpRef ? `__FETCH__${inpRef}` : '')
    const output = out ? normalize(out) : (outRef ? `__FETCH__${outRef}` : '')

    if (input || output) samples.push({ input, output })
  }

  if (samples.length > 0) return samples
  return genericScrape(html)
}

/** DMOJ: pre or div pairs */
const dmojScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const pres = $('pre').toArray().map((el: any) => rawText($(el))).filter((s: string) => s.length > 0)
  const paired = pairAlternating(pres)
  return paired.length ? paired : genericScrape(html)
}

/** oj.uz: generic */
const ojuzScraper: Scraper = (html) => genericScrape(html)

/** LOJ.ac / UOJ: generic (renders via JS but SSR leaves pre tags) */
const ujojScraper: Scraper = (html) => genericScrape(html)

/** Nowcoder: multiple possible structures */
const nowcoderScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const samples: Sample[] = []
  // Try structured "输入"/"输出" panels
  $('.question-oi-mod .oi-mod-panel, .subject-question-main-detail').each(() => { /* collected later */ })
  const pres = $('pre').toArray().map((el: any) => rawText($(el))).filter((s: string) => s.length > 0)
  const paired = pairAlternating(pres)
  if (paired.length) return paired
  return genericScrape(html)
}

/** Yukicoder: pre or codeblock */
const yukicoderScraper: Scraper = (html) => genericScrape(html)

/** Kilonova: specific .statement-sample-text or generic */
const kilonovaScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const ins = $('.statement-sample-input, .sample-input pre').toArray()
  const outs = $('.statement-sample-output, .sample-output pre').toArray()
  const samples: Sample[] = []
  for (let i = 0; i < Math.min(ins.length, outs.length); i++) {
    samples.push({ input: rawText($(ins[i]!)), output: rawText($(outs[i]!)) })
  }
  if (samples.length) return samples
  return genericScrape(html)
}

/** Szkopuł: pre tags with class specific */
const szkopulScraper: Scraper = (html) => genericScrape(html)

/** CSAcademy: generic */
const csacademyScraper: Scraper = (html) => genericScrape(html)

/** Lightoj: pre alternating */
const lightojScraper: Scraper = (html) => {
  const $ = cheerio.load(html)
  const pres = $('pre').toArray().map((el: any) => rawText($(el)))
  return pairAlternating(pres).length ? pairAlternating(pres) : genericScrape(html)
}

/** MIPT / Codeforces-like (older judges) */
const mptScraper: Scraper = (html) => genericScrape(html)

/** qoj.ac: likely Codeforces-compatible style */
const qojScraper: Scraper = (html) => codeforcesScraper(html, new URL('https://qoj.ac'))

// Map canonical hosts to scrapers
const SCRAPERS: Record<string, Scraper> = {
  'codeforces.com': codeforcesScraper,
  'atcoder.jp': atcoderScraper,
  'codechef.com': codechefScraper,
  'acmicpc.net': baekjoonScraper,
  'cses.fi': csesScraper,
  'open.kattis.com': kattisScraper,
  'usaco.org': usacoScraper,
  'luogu.com.cn': luoguScraper,
  'spoj.com': spojScraper,
  'acm.hdu.edu.cn': hduScraper,
  'poj.org': pojScraper,
  'onlinejudge.org': uvaScraper,
  'acm.timus.ru': timusScraper,
  'hackerrank.com': hackerrankScraper,
  'arena.topcoder.com': topcoderScraper,
  'eolymp.com': eolympScraper,
  'dmoj.ca': dmojScraper,
  'oj.uz': ojuzScraper,
  'loj.ac': ujojScraper,
  'uoj.ac': ujojScraper,
  'ac.nowcoder.com': nowcoderScraper,
  'yukicoder.me': yukicoderScraper,
  'kilonova.ro': kilonovaScraper,
  'szkopul.edu.pl': szkopulScraper,
  'csacademy.com': csacademyScraper,
  'lightoj.com': lightojScraper,
  'acm.mipt.ru': mptScraper,
  'qoj.ac': qojScraper,

  // The rest use genericScrape (inherited through SCRAPERS lookup miss)
  'pintia.cn': genericScrape,
  'hustoj.org': genericScrape,
  'lydsy.com': genericScrape,
  'codah.club': genericScrape,
  'judge.u-aizu.ac.jp': genericScrape,
  'cdoj.site': genericScrape,
  'ac.2333.moe': genericScrape,
  'acm.fzu.edu.cn': genericScrape,
  'acm.csu.edu.cn': genericScrape,
  'acm.scu.edu.cn': genericScrape,
  'acdream.info': genericScrape,
  'openjudge.cn': genericScrape,
  'hihocoder.com': genericScrape,
  'acm.hit.edu.cn': genericScrape,
  'acm.hrbust.edu.cn': genericScrape,
  '51nod.com': genericScrape,
  'nanti.jisuanke.com': genericScrape,
  'darkbzoj.cc': genericScrape,
  'cpc.csgrandeur.cn': genericScrape,
  'oph.co': genericScrape,
  'judge.yosupo.jp': genericScrape,
  'oj.vnoi.info': genericScrape,
  'tlx.toki.id': genericScrape,
  'new.bzoj.org': genericScrape,
  'olymp.krsu.kg': genericScrape,
  'codeany.org': genericScrape,
}

export function extractSamples(html: string, finalUrl: string, canonicalHost: string): Sample[] {
  const u = new URL(finalUrl)
  const scraper = SCRAPERS[canonicalHost] ?? genericScrape
  let samples: Sample[] = []
  try {
    samples = scraper(html, u)
  } catch {
    samples = []
  }
  if (samples.length === 0) {
    try { samples = genericScrape(html) } catch { samples = [] }
  }

  // Final: drop empty, clean, cap size and count
  return samples
    .map((s) => ({
      // Preserve the __FETCH__ sentinel; otherwise normalize whitespace.
      input: s.input.startsWith('__FETCH__') ? s.input : normalize(s.input),
      output: s.output.startsWith('__FETCH__') ? s.output : normalize(s.output),
    }))
    // Keep samples where at least one side is non-empty. For sites that only expose
    // sample inputs (not outputs), we still want the user to see it and fill the
    // expected output manually.
    .filter((s) => s.input.length > 0 || s.output.length > 0)
    .slice(0, 10)
    .map((s) => ({
      input: s.input.startsWith('__FETCH__') ? s.input : s.input.slice(0, 50_000),
      output: s.output.startsWith('__FETCH__') ? s.output : s.output.slice(0, 50_000),
    }))
}
