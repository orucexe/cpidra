export type FormatResponse =
  | { ok: true; formatted: string }
  | { ok: false; stderr?: string }

export async function formatCpp(args: {
  content: string
  path?: string
  style?: string
  signal?: AbortSignal
}): Promise<FormatResponse> {
  const res = await fetch('/api/format', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      content: args.content,
      path: args.path ?? 'main.cpp',
      style: args.style ?? 'LLVM',
    }),
    signal: args.signal,
  })
  const json = (await res.json()) as FormatResponse
  if (!res.ok) return { ok: false, stderr: 'Server error' }
  return json
}

