import type { IdeFile } from '@/stores/ideStore'

type SharePayload = {
  v: 1
  files: IdeFile[]
  entry?: string
}

function toBase64Url(input: string): string {
  const b64 = btoa(unescape(encodeURIComponent(input)))
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(input: string): string {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '==='.slice((b64.length + 3) % 4)
  return decodeURIComponent(escape(atob(padded)))
}

export function encodeShare(payload: SharePayload): string {
  return toBase64Url(JSON.stringify(payload))
}

export function decodeShare(raw: string): SharePayload | null {
  try {
    const json = fromBase64Url(raw)
    const parsed = JSON.parse(json) as Partial<SharePayload>
    if (parsed?.v !== 1) return null
    if (!Array.isArray(parsed.files) || parsed.files.length === 0) return null
    const files = parsed.files
      .filter(
        (f): f is IdeFile =>
          !!f &&
          typeof (f as IdeFile).path === 'string' &&
          typeof (f as IdeFile).content === 'string',
      )
      .slice(0, 32)
    if (!files.length) return null
    return {
      v: 1,
      files,
      entry: typeof parsed.entry === 'string' ? parsed.entry : undefined,
    }
  } catch {
    return null
  }
}

