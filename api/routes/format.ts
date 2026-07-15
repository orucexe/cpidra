import { Router, type Request, type Response } from 'express'
import { spawn } from 'child_process'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { fileURLToPath } from 'url'

type FormatRequestBody = {
  content: string
  path?: string
  style?: string
}

type FormatResponseBody = {
  ok: boolean
  formatted?: string
  stderr?: string
}

const router = Router()

const MAX_BYTES = 600_000
const TIMEOUT_MS = 3000

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
// api/routes -> project root
const PROJECT_ROOT = path.resolve(__dirname, '../..')

function safeToString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Resolve clang-format binary: env override, project bin, PATH, common locations. */
function resolveClangFormat(): string {
  const fromEnv = process.env.CLANG_FORMAT?.trim()
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv

  const candidates = [
    path.join(PROJECT_ROOT, 'bin', 'clang-format'),
    path.join(PROJECT_ROOT, 'bin', 'clang-format.exe'),
    path.join(os.homedir(), '.local', 'bin', 'clang-format'),
    path.join(os.homedir(), '.grok', 'bin', 'clang-format'),
    '/usr/bin/clang-format',
    '/usr/local/bin/clang-format',
    // Windows / MSYS2
    'C:\\msys64\\ucrt64\\bin\\clang-format.exe',
  ]

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      /* ignore */
    }
  }

  return 'clang-format'
}

function collectLimited(
  stream: NodeJS.ReadableStream,
  limitBytes: number,
): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let total = 0
    stream.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
      if (total + buf.length > limitBytes) {
        const remaining = Math.max(0, limitBytes - total)
        if (remaining > 0) chunks.push(buf.subarray(0, remaining))
        stream.removeAllListeners('data')
        resolve(Buffer.concat(chunks).toString('utf-8'))
        return
      }
      chunks.push(buf)
      total += buf.length
    })
    stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
    stream.on('error', () => resolve(Buffer.concat(chunks).toString('utf-8')))
  })
}

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Partial<FormatRequestBody>
  const content = safeToString(body.content)
  const filePath = safeToString(body.path) || 'main.cpp'
  const style = safeToString(body.style) || 'LLVM'

  // Security: validate style to prevent argument injection
  // Only allow known safe style names or simple {key: value} format
  const ALLOWED_STYLES = new Set(['LLVM', 'Google', 'Chromium', 'Mozilla', 'WebKit', 'Microsoft', 'GNU'])
  if (!ALLOWED_STYLES.has(style) && !/^\{[A-Za-z0-9:, _"'-]+\}$/.test(style)) {
    res.status(200).json({ ok: false, stderr: 'Invalid format style' } satisfies FormatResponseBody)
    return
  }

  // Security: validate filePath - only allow simple filenames, no path traversal
  const safeFilePath = filePath.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'main.cpp'

  if (!content) {
    res.status(200).json({ ok: false, stderr: 'No content provided' } satisfies FormatResponseBody)
    return
  }

  const inputBuf = Buffer.from(content, 'utf-8')
  const limited = inputBuf.subarray(0, Math.min(inputBuf.length, MAX_BYTES))

  const isWindows = process.platform === 'win32'
  const clangFormatBin = resolveClangFormat()

  let child: ReturnType<typeof spawn>
  try {
    child = spawn(clangFormatBin, [`-style=${style}`, `-assume-filename=${safeFilePath}`], {
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: !isWindows,
      windowsHide: true,
    })
  } catch (err) {
    res.status(200).json({
      ok: false,
      stderr: `Failed to spawn clang-format: ${err instanceof Error ? err.message : String(err)}`,
    } satisfies FormatResponseBody)
    return
  }

  let spawnErr: string | null = null
  child.on('error', (err: NodeJS.ErrnoException) => {
    spawnErr =
      err.code === 'ENOENT'
        ? 'clang-format is not installed on the server.\n' +
          'Install it (e.g. `sudo dnf install clang-tools-extra` / `sudo apt install clang-format`) ' +
          'or place a binary at bin/clang-format, or set CLANG_FORMAT to its path.'
        : err.message
  })

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    try {
      if (isWindows) {
        child.kill('SIGKILL')
      } else if (child.pid) {
        process.kill(-child.pid, 'SIGKILL')
      }
    } catch {
      try {
        child.kill('SIGKILL')
      } catch { /* ignore */ }
    }
  }, TIMEOUT_MS)

  try {
    child.stdin?.write(limited)
    child.stdin?.end()
  } catch { /* ignore EPIPE when clang-format not found */ }

  const [stdout, stderr] = await Promise.all([
    child.stdout ? collectLimited(child.stdout, MAX_BYTES) : Promise.resolve(''),
    child.stderr ? collectLimited(child.stderr, MAX_BYTES) : Promise.resolve(''),
  ])

  const exitCode: number | null = await new Promise((resolve) => {
    child.on('close', (code) => resolve(code))
    child.on('error', () => resolve(null))
  })

  clearTimeout(timer)

  if (spawnErr) {
    res.status(200).json({ ok: false, stderr: spawnErr } satisfies FormatResponseBody)
    return
  }

  if (timedOut || exitCode !== 0) {
    res.status(200).json({
      ok: false,
      stderr: timedOut ? 'Format timed out' : stderr || 'Format failed',
    } satisfies FormatResponseBody)
    return
  }

  res.status(200).json({
    ok: true,
    formatted: stdout,
  } satisfies FormatResponseBody)
})

export default router

