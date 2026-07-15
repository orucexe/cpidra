export type Sample = { input: string; output: string }

export type SamplesResponse =
  | { ok: true; samples: Sample[]; host: string }
  | { ok: false; error: string }

export async function fetchSamples(
  url: string,
  options?: { signal?: AbortSignal; cookies?: string },
): Promise<SamplesResponse> {
  try {
    const res = await fetch('/api/samples', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        url,
        // Used for Codeforces (Playwright + session) to bypass Cloudflare
        cookies: options?.cookies || undefined,
      }),
      signal: options?.signal,
    })
    const json = (await res.json()) as SamplesResponse
    return json
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Request failed' }
  }
}

/**
 * Line-level diff.
 *  - For each side, a line can be marked as `same` or `diff`.
 *  - `diff` on the expected side means this line is missing from your output (highlight green).
 *  - `diff` on the actual side means this line is wrong/extra (highlight red).
 *  - The arrays are aligned in parallel (index-to-index) so rendering can scroll together.
 */
export type DiffLine = { type: 'same' | 'diff'; text: string } | { type: 'pad' }

export function diffLines(expectedStr: string, actualStr: string): { expected: DiffLine[]; actual: DiffLine[] } {
  const a = expectedStr.replace(/\r\n/g, '\n').split('\n')
  const b = actualStr.replace(/\r\n/g, '\n').split('\n')

  const n = a.length
  const m = b.length

  // For very large diffs, fall back to line-index equality (not optimal but safe).
  if (n > 2000 || m > 2000) {
    const maxLen = Math.max(n, m)
    const expected: DiffLine[] = []
    const actual: DiffLine[] = []
    for (let k = 0; k < maxLen; k++) {
      const av = a[k]
      const bv = b[k]
      if (av !== undefined && bv !== undefined) {
        const same = av === bv
        expected.push({ type: same ? 'same' : 'diff', text: av })
        actual.push({ type: same ? 'same' : 'diff', text: bv })
      } else if (av !== undefined) {
        expected.push({ type: 'diff', text: av })
        actual.push({ type: 'pad' })
      } else if (bv !== undefined) {
        expected.push({ type: 'pad' })
        actual.push({ type: 'diff', text: bv })
      }
    }
    return { expected, actual }
  }

  // LCS table
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i]![j] = dp[i + 1]![j + 1]! + 1
      else dp[i]![j] = Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
    }
  }

  // Walk the LCS, emitting parallel rows so both sides stay aligned.
  const expected: DiffLine[] = []
  const actual: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      expected.push({ type: 'same', text: a[i]! })
      actual.push({ type: 'same', text: b[j]! })
      i++
      j++
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      // This expected line is missing from actual
      expected.push({ type: 'diff', text: a[i]! })
      actual.push({ type: 'pad' })
      i++
    } else {
      // This actual line is extra/wrong
      expected.push({ type: 'pad' })
      actual.push({ type: 'diff', text: b[j]! })
      j++
    }
  }
  while (i < n) {
    expected.push({ type: 'diff', text: a[i]! })
    actual.push({ type: 'pad' })
    i++
  }
  while (j < m) {
    expected.push({ type: 'pad' })
    actual.push({ type: 'diff', text: b[j]! })
    j++
  }
  return { expected, actual }
}
