import { Router, type Request, type Response } from 'express'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { spawn } from 'child_process'

type CompileRunRequestBody = {
  files: Array<{ path: string; content: string }>
  entry: string
  stdin?: string
  language?: 'cpp' | 'python'
  standard?: 'c++17' | 'c++20' | 'c++23'
  optimization?: 'O0' | 'O1' | 'O2' | 'O3' | 'Os'
  warnings?: boolean
  compilerFlags?: string[]
}

type CompileRunResponseBody = {
  ok: boolean
  compile: {
    success: boolean
    stdout: string
    stderr: string
  }
  run?: {
    exitCode: number | null
    stdout: string
    stderr: string
    timedOut: boolean
    durationMs: number
  }
}

const router = Router()

const MAX_FILES = 32
const MAX_FILE_BYTES = 512_000
const MAX_STDIN_BYTES = 200_000
const MAX_OUTPUT_BYTES = 300_000
const RUN_TIMEOUT_MS = 4000

const ALLOWED_EXTENSIONS = new Set([
  'cpp',
  'cc',
  'cxx',
  'h',
  'hpp',
  'py',
  'txt',
  'md',
  'js',
  'jsx',
  'ts',
  'tsx',
  'html',
  'css',
  'xml',
  'toml',
  'env',
  'sql',
  'json',
  'yml',
  'yaml',
  'csv',
  'tsv',
  'in',
  'out',
  'log',
  'cfg',
  'ini',
])

function getExtension(p: string): string | null {
  const name = p.split('/').pop() ?? ''
  const idx = name.lastIndexOf('.')
  if (idx <= 0 || idx === name.length - 1) return null
  return name.slice(idx + 1).toLowerCase()
}

function isAllowedPath(p: string): boolean {
  if (p.length > 220) return false
  const ext = getExtension(p)
  if (!ext) return false
  if (!ALLOWED_EXTENSIONS.has(ext)) return false
  return true
}

function isSafeRelativePath(p: string): boolean {
  if (!p) return false
  if (p.includes('\0')) return false
  if (path.isAbsolute(p)) return false
  const normalized = p.replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length === 0) return false
  if (parts.some((seg) => seg === '..')) return false
  return true
}

function safeToString(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

async function collectStream(
  stream: NodeJS.ReadableStream,
  limitBytes: number,
): Promise<string> {
  const chunks: Buffer[] = []
  let total = 0
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    if (total + buf.length > limitBytes) {
      const remaining = Math.max(0, limitBytes - total)
      if (remaining > 0) chunks.push(buf.subarray(0, remaining))
      break
    }
    chunks.push(buf)
    total += buf.length
  }
  return Buffer.concat(chunks).toString('utf-8')
}

const isWindows = process.platform === 'win32'

async function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs?: number; outputLimitBytes: number },
): Promise<{
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  durationMs: number
  spawnError?: string
}> {
  const start = Date.now()

  let child: ReturnType<typeof spawn>
  try {
    child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      // On Windows, detached with a process group is not supported the same way
      // and calling process.kill(-pid) throws EINVAL. Only detach on POSIX.
      detached: !isWindows,
      windowsHide: true,
      shell: false,
    })
  } catch (err) {
    return {
      exitCode: null,
      stdout: '',
      stderr: `Failed to spawn "${command}": ${err instanceof Error ? err.message : String(err)}`,
      timedOut: false,
      durationMs: Date.now() - start,
      spawnError: err instanceof Error ? err.message : String(err),
    }
  }

  // Catch spawn errors (e.g., ENOENT if g++/python3 is missing) so they don't crash the server
  let spawnErrorMsg: string | null = null
  child.on('error', (err: NodeJS.ErrnoException) => {
    spawnErrorMsg =
      err.code === 'ENOENT'
        ? `Command not found: "${command}". Is it installed and on PATH?`
        : err.message
  })

  const killChild = () => {
    if (!child.pid) return
    try {
      if (isWindows) {
        child.kill('SIGKILL')
      } else {
        process.kill(-child.pid, 'SIGKILL')
      }
    } catch {
      try {
        child.kill('SIGKILL')
      } catch { /* ignore */ }
    }
  }

  const timeoutMs = options.timeoutMs ?? 0
  let timedOut = false
  let timer: NodeJS.Timeout | undefined

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true
      killChild()
    }, timeoutMs)
  }

  const stdin = safeToString(options.stdin)
  if (stdin && child.stdin) {
    try {
      const stdinBuf = Buffer.from(stdin, 'utf-8')
      child.stdin.write(stdinBuf.subarray(0, Math.min(stdinBuf.length, MAX_STDIN_BYTES)))
    } catch { /* ignore EPIPE */ }
  }
  try { child.stdin?.end() } catch { /* ignore */ }

  const [stdout, stderr] = await Promise.all([
    child.stdout ? collectStream(child.stdout, options.outputLimitBytes) : Promise.resolve(''),
    child.stderr ? collectStream(child.stderr, options.outputLimitBytes) : Promise.resolve(''),
  ])

  const exitCode: number | null = await new Promise((resolve) => {
    child.on('close', (code) => resolve(code))
    child.on('error', () => resolve(null))
  })

  if (timer) clearTimeout(timer)

  return {
    exitCode,
    stdout,
    stderr: spawnErrorMsg ? `${spawnErrorMsg}\n${stderr}` : stderr,
    timedOut,
    durationMs: Date.now() - start,
    spawnError: spawnErrorMsg ?? undefined,
  }
}

router.post('/', async (req: Request, res: Response): Promise<void> => {
  const body = (req.body ?? {}) as Partial<CompileRunRequestBody>
  const files = Array.isArray(body.files) ? body.files : []
  const entry = safeToString(body.entry)
  const stdin = safeToString(body.stdin)
  const language = body.language === 'python' ? 'python' : 'cpp'
  const standard =
    body.standard === 'c++17' || body.standard === 'c++20' || body.standard === 'c++23'
      ? body.standard
      : 'c++23'
  const optimization =
    body.optimization === 'O0' ||
      body.optimization === 'O1' ||
      body.optimization === 'O2' ||
      body.optimization === 'O3' ||
      body.optimization === 'Os'
      ? body.optimization
      : 'O2'
  const warnings = typeof body.warnings === 'boolean' ? body.warnings : true
  const compilerFlags = Array.isArray(body.compilerFlags)
    ? body.compilerFlags
      .filter((v): v is string => typeof v === 'string')
      .map((v) => v.trim())
      .filter((v) => /^-[A-Za-z0-9_,=:+./-]{1,80}$/.test(v))
      // Block dangerous flags that could read/write arbitrary files or execute code
      .filter((v) => !/^-(include|isystem|imacros|idirafter|iprefix|iwithprefix|isysroot|MF|MQ|MT|o|x)\b/i.test(v))
      .filter((v) => !v.includes('..'))
      .slice(0, 20)
    : []

  if (!entry || !isSafeRelativePath(entry)) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Invalid entry path' },
    } satisfies CompileRunResponseBody)
    return
  }
  if (language === 'python' && !/\.py$/i.test(entry)) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Python entry must be a .py file' },
    } satisfies CompileRunResponseBody)
    return
  }
  if (language === 'cpp' && !/\.(cpp|cc|cxx)$/i.test(entry)) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'C++ entry must be a .cpp/.cc/.cxx file' },
    } satisfies CompileRunResponseBody)
    return
  }

  if (files.length === 0 || files.length > MAX_FILES) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Invalid file list' },
    } satisfies CompileRunResponseBody)
    return
  }

  const invalid = files.find((f) => !f || !isSafeRelativePath(safeToString(f.path)))
  if (invalid) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Invalid file path' },
    } satisfies CompileRunResponseBody)
    return
  }
  const invalidExt = files.find((f) => !isAllowedPath(safeToString(f.path).replace(/\\/g, '/')))
  if (invalidExt) {
    res.status(400).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Unsupported file extension' },
    } satisfies CompileRunResponseBody)
    return
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cpp-ide-'))
  try {
    await Promise.all(
      files.map(async (f) => {
        const p = safeToString(f.path).replace(/\\/g, '/')
        const abs = path.join(tempDir, p)
        // Security: verify resolved path stays within tempDir
        const resolved = path.resolve(abs)
        if (!resolved.startsWith(path.resolve(tempDir))) {
          throw new Error('Path escape attempt blocked')
        }
        await fs.mkdir(path.dirname(abs), { recursive: true })
        const content = safeToString(f.content)
        const buf = Buffer.from(content, 'utf-8')
        await fs.writeFile(abs, buf.subarray(0, Math.min(buf.length, MAX_FILE_BYTES)))
      }),
    )

    const entryAbs = path.join(tempDir, entry.replace(/\\/g, '/'))

    if (language === 'python') {
      // On Windows, `python3` often doesn't exist; fall back to `python`.
      const pythonCmd = isWindows ? 'python' : 'python3'

      // Step 1: Syntax check (equivalent to "compile" for Python)
      // Uses py_compile to catch syntax errors before running
      const compileResult = await runProcess(pythonCmd, ['-m', 'py_compile', entryAbs], {
        cwd: tempDir,
        timeoutMs: RUN_TIMEOUT_MS,
        outputLimitBytes: MAX_OUTPUT_BYTES,
      })

      if (compileResult.exitCode !== 0 || compileResult.spawnError) {
        // Syntax error or import error detected
        // Clean up ANSI color codes and temp path from error message for readability
        let compileStderr = compileResult.stderr
        // Remove ANSI escape sequences
        compileStderr = compileStderr.replace(/\x1b\[[0-9;]*m/g, '')
        // Replace temp dir path with just the filename for cleaner output
        const tempDirEscaped = tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        compileStderr = compileStderr.replace(new RegExp(tempDirEscaped + '[/\\\\]?', 'g'), '')

        res.status(200).json({
          ok: true,
          compile: {
            success: false,
            stdout: '',
            stderr: compileStderr || 'Syntax check failed',
          },
        } satisfies CompileRunResponseBody)
        return
      }

      // Step 2: Run the script
      const runResult = await runProcess(pythonCmd, ['-u', entryAbs], {
        cwd: tempDir,
        stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        outputLimitBytes: MAX_OUTPUT_BYTES,
      })

      // Clean up ANSI codes and temp paths from runtime stderr too
      let runStderr = runResult.stderr
      runStderr = runStderr.replace(/\x1b\[[0-9;]*m/g, '')
      const tempDirEscaped2 = tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      runStderr = runStderr.replace(new RegExp(tempDirEscaped2 + '[/\\\\]?', 'g'), '')

      res.status(200).json({
        ok: true,
        compile: {
          success: true,
          stdout: '',
          stderr: '',
        },
        run: {
          exitCode: runResult.exitCode,
          stdout: runResult.stdout,
          stderr: runStderr,
          timedOut: runResult.timedOut,
          durationMs: runResult.durationMs,
        },
      } satisfies CompileRunResponseBody)
      return
    }

    const sources = files
      .map((f) => safeToString(f.path).replace(/\\/g, '/'))
      .filter((p) => /\.(cpp|cc|cxx)$/i.test(p))
      .map((p) => path.join(tempDir, p))

    const programPath = path.join(tempDir, isWindows ? 'program.exe' : 'program')
    const compileArgs = [
      `-std=${standard}`,
      `-${optimization}`,
      '-pipe',
      '-fno-diagnostics-color',
      ...(warnings ? ['-Wall', '-Wextra'] : []),
      ...compilerFlags,
      ...Array.from(new Set([entryAbs, ...sources])),
      '-o',
      programPath,
    ]

    const compileResult = await runProcess('g++', compileArgs, {
      cwd: tempDir,
      outputLimitBytes: MAX_OUTPUT_BYTES,
    })

    // Helper to clean temp paths from error messages
    const cleanPath = (text: string): string => {
      const escaped = tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return text.replace(new RegExp(escaped + '[/\\\\]?', 'g'), '')
    }

    if (compileResult.exitCode !== 0) {
      res.status(200).json({
        ok: true,
        compile: {
          success: false,
          stdout: cleanPath(compileResult.stdout),
          stderr: cleanPath(compileResult.stderr) || 'Build failed',
        },
      } satisfies CompileRunResponseBody)
      return
    }

    // Use absolute path for the built executable so Windows can find it.
    // On Windows, the first execution of a newly compiled .exe triggers a Defender/SmartScreen
    // scan that adds ~1000ms. We do a "warm-up" run (with immediate kill) to absorb that cost
    // so the actual timed run reflects the program's real performance.
    if (isWindows) {
      const warmup = spawn(programPath, [], {
        cwd: tempDir,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
      warmup.stdin?.end()
      await new Promise<void>((resolve) => {
        const t = setTimeout(() => { try { warmup.kill() } catch {} resolve() }, 2000)
        warmup.on('close', () => { clearTimeout(t); resolve() })
        warmup.on('error', () => { clearTimeout(t); resolve() })
      })
    }

    const runResult = await runProcess(programPath, [], {
      cwd: tempDir,
      stdin,
      timeoutMs: RUN_TIMEOUT_MS,
      outputLimitBytes: MAX_OUTPUT_BYTES,
    })

    res.status(200).json({
      ok: true,
      compile: {
        success: true,
        stdout: cleanPath(compileResult.stdout),
        stderr: cleanPath(compileResult.stderr),
      },
      run: {
        exitCode: runResult.exitCode,
        stdout: runResult.stdout,
        stderr: cleanPath(runResult.stderr),
        timedOut: runResult.timedOut,
        durationMs: runResult.durationMs,
      },
    } satisfies CompileRunResponseBody)
  } catch (e) {
    res.status(500).json({
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Build service error' },
    } satisfies CompileRunResponseBody)
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true })
  }
})

export default router
