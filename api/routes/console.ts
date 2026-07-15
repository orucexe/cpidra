import { spawn, ChildProcess } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'
import * as os from 'os'
import { WebSocketServer, WebSocket } from 'ws'
import { compileProject } from '../services/compile.ts'
import type { FileInfo, CompileResult } from '../services/compile.ts'

type ConsoleSession = {
  ws: WebSocket
  process?: ChildProcess
  tempDir: string
  isRunning: boolean
}

const sessions = new Map<string, ConsoleSession>()

function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
}

async function cleanupSession(sessionId: string) {
  const session = sessions.get(sessionId)
  if (!session) return
  if (session.process) {
    session.process.kill('SIGTERM')
    setTimeout(() => session.process?.kill('SIGKILL'), 1000)
  }
  try { await fs.promises.rm(session.tempDir, { recursive: true, force: true }) } catch { }
  sessions.delete(sessionId)
}

const MAX_SESSIONS = 20

export function setupConsoleWebSocket(wss: WebSocketServer) {
  wss.on('connection', (ws: WebSocket) => {
    // Limit concurrent sessions to prevent DoS
    if (sessions.size >= MAX_SESSIONS) {
      ws.send(JSON.stringify({ type: 'error', data: 'Server is at capacity. Try again later.' }))
      ws.close()
      return
    }

    const sessionId = generateSessionId()
    const tempDir = path.join(os.tmpdir(), `cpidra_console_${sessionId}`)
    const session: ConsoleSession = { ws, tempDir, isRunning: false }
    sessions.set(sessionId, session)

    ws.on('message', async (data: Buffer) => {
      try {
        const msg = JSON.parse(data.toString())
        if (msg.type === 'start') await handleStart(session, msg)
        else if (msg.type === 'input') await handleInput(session, msg)
        else if (msg.type === 'stop') await handleStop(session)
      } catch (err) {
        ws.send(JSON.stringify({ type: 'error', data: err instanceof Error ? err.message : 'Invalid message' }))
      }
    })
    ws.on('close', () => cleanupSession(sessionId))
    ws.on('error', () => cleanupSession(sessionId))
    ws.send(JSON.stringify({ type: 'ready', sessionId }))
  })
}

async function handleStart(session: ConsoleSession, msg: any) {
  if (session.isRunning) return session.ws.send(JSON.stringify({ type: 'error', data: 'Already running' }))
  const { files, entry, language, stdin = '' } = msg
  const isWindows = process.platform === 'win32'
  const pythonCmd = isWindows ? 'python' : 'python3'

  // --- Security validations ---
  if (!entry || typeof entry !== 'string') {
    return session.ws.send(JSON.stringify({ type: 'error', data: 'Invalid entry path' }))
  }
  if (!Array.isArray(files) || files.length === 0 || files.length > 32) {
    return session.ws.send(JSON.stringify({ type: 'error', data: 'Invalid file list (max 32 files)' }))
  }

  // Validate each file path - prevent path traversal
  for (const f of files) {
    if (!f || typeof f.path !== 'string' || typeof f.content !== 'string') {
      return session.ws.send(JSON.stringify({ type: 'error', data: 'Invalid file entry' }))
    }
    const normalized = f.path.replace(/\\/g, '/')
    if (!normalized || normalized.includes('\0') || path.isAbsolute(normalized)) {
      return session.ws.send(JSON.stringify({ type: 'error', data: `Unsafe file path: ${f.path}` }))
    }
    const parts = normalized.split('/').filter(Boolean)
    if (parts.some((seg: string) => seg === '..')) {
      return session.ws.send(JSON.stringify({ type: 'error', data: `Path traversal blocked: ${f.path}` }))
    }
    if (f.content.length > 512_000) {
      return session.ws.send(JSON.stringify({ type: 'error', data: `File too large: ${f.path} (max 512KB)` }))
    }
  }

  // Validate entry is one of the provided files
  const entryNorm = entry.replace(/\\/g, '/')
  if (!files.some((f: any) => f.path.replace(/\\/g, '/') === entryNorm)) {
    return session.ws.send(JSON.stringify({ type: 'error', data: 'Entry file not found in file list' }))
  }

  // Validate language
  if (language !== 'cpp' && language !== 'c++' && language !== 'python') {
    return session.ws.send(JSON.stringify({ type: 'error', data: 'Unsupported language' }))
  }
  // --- End security validations ---

  try {
    await fs.promises.mkdir(session.tempDir, { recursive: true })
    for (const f of files) {
      const safePath = f.path.replace(/\\/g, '/')
      const fp = path.join(session.tempDir, safePath)
      // Double-check resolved path is within tempDir
      const resolved = path.resolve(fp)
      if (!resolved.startsWith(path.resolve(session.tempDir))) {
        return session.ws.send(JSON.stringify({ type: 'error', data: `Path escape blocked: ${f.path}` }))
      }
      await fs.promises.mkdir(path.dirname(fp), { recursive: true })
      await fs.promises.writeFile(fp, f.content.slice(0, 512_000))
    }
    session.ws.send(JSON.stringify({ type: 'system', data: 'Compiling...' }))
    let executable: string | null = null
    if (language === 'cpp' || language === 'c++') {
      const fileInfos: FileInfo[] = files.map((f: any) => ({ path: path.join(session.tempDir, f.path), content: f.content }))
      const result: CompileResult = await compileProject(fileInfos, { entry, standard: 'c++17', optimization: 'O0', warnings: true })
      if (!result.success) {
        session.isRunning = false
        // Clean ANSI codes and temp paths from compile error
        let cleanErr = result.stderr.replace(/\x1b\[[0-9;]*m/g, '')
        const escaped = session.tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        cleanErr = cleanErr.replace(new RegExp(escaped + '[/\\\\]?', 'g'), '')
        session.ws.send(JSON.stringify({ type: 'compile_error', data: cleanErr }))
        session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
        return
      }
      executable = result.executable

      // Windows: warm up the freshly compiled exe so Defender first-scan latency
      // doesn't count against the user's program run time. Done BEFORE sending
      // "Running..." so the client-side timing starts at the warm cache.
      if (isWindows && executable) {
        const warmup = spawn(executable, [], {
          cwd: path.dirname(executable),
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        })
        try { warmup.stdin?.end() } catch { /* ignore */ }
        await new Promise<void>((resolve) => {
          const t = setTimeout(() => { try { warmup.kill() } catch { /* ignore */ } resolve() }, 2500)
          warmup.on('close', () => { clearTimeout(t); resolve() })
          warmup.on('error', () => { clearTimeout(t); resolve() })
        })
      }

      session.ws.send(JSON.stringify({ type: 'system', data: 'Running...' }))
    } else if (language === 'python') {
      // Syntax check before running (like compile step for C++)
      const { spawn: spawnSync } = await import('child_process')
      const syntaxCheck = await new Promise<{ exitCode: number; stderr: string }>((resolve) => {
        const child = spawnSync(pythonCmd, ['-m', 'py_compile', path.join(session.tempDir, entry)], {
          cwd: session.tempDir,
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          env: { ...process.env, PYTHONUNBUFFERED: '1', NO_COLOR: '1' },
        })
        let stderr = ''
        child.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
        child.on('error', () => resolve({ exitCode: 1, stderr: 'Failed to run syntax check' }))
        child.on('close', (code) => resolve({ exitCode: code ?? 1, stderr }))
      })

      if (syntaxCheck.exitCode !== 0) {
        session.isRunning = false
        let cleanErr = syntaxCheck.stderr.replace(/\x1b\[[0-9;]*m/g, '')
        const escaped = session.tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        cleanErr = cleanErr.replace(new RegExp(escaped + '[/\\\\]?', 'g'), '')
        session.ws.send(JSON.stringify({ type: 'compile_error', data: cleanErr || 'Syntax error' }))
        session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
        return
      }

      executable = pythonCmd
      session.ws.send(JSON.stringify({ type: 'system', data: 'Running...' }))
    }
    if (!executable) {
      session.isRunning = false
      session.ws.send(JSON.stringify({ type: 'error', data: 'Unsupported language' }))
      session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
      return
    }
    const args = language === 'python' ? ['-u', path.join(session.tempDir, entry)] : []
    const cwd = language === 'python' ? session.tempDir : path.dirname(executable)
    const exePath = language === 'python' ? pythonCmd : executable

    // Helper to clean ANSI codes and temp paths from output
    const cleanOutput = (text: string): string => {
      // Remove ANSI escape sequences
      let cleaned = text.replace(/\x1b\[[0-9;]*m/g, '')
      // Remove temp dir path for cleaner display
      const escaped = session.tempDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      cleaned = cleaned.replace(new RegExp(escaped + '[/\\\\]?', 'g'), '')
      return cleaned
    }

    try {
      session.process = spawn(exePath, args, {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: { ...process.env, TERM: 'dumb', PYTHONUNBUFFERED: '1', NO_COLOR: '1' },
        detached: false,
        windowsHide: true,
      })
    } catch (err) {
      session.isRunning = false
      session.ws.send(JSON.stringify({ type: 'error', data: err instanceof Error ? err.message : 'Failed to spawn process' }))
      session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
      return
    }
    session.isRunning = true
    // Send initial stdin if provided, but don't close stdin - keep it open for interactive input
    if (stdin && session.process.stdin) {
      session.process.stdin.write(stdin)
      if (!stdin.endsWith('\n')) session.process.stdin.write('\n')
    }
    // Keep stdin open by not ending it - the process will wait for more input
    session.process.stdout?.on('data', (d: Buffer) => session.ws.send(JSON.stringify({ type: 'output', data: cleanOutput(d.toString()) })))
    session.process.stderr?.on('data', (d: Buffer) => session.ws.send(JSON.stringify({ type: 'error', data: cleanOutput(d.toString()) })))
    session.process.on('exit', (code: number | null) => {
      session.isRunning = false
      session.ws.send(JSON.stringify({ type: 'exit', code: code ?? 0 }))
    })
    session.process.on('error', (err: Error) => {
      session.isRunning = false
      session.ws.send(JSON.stringify({ type: 'error', data: err.message }))
      session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
    })
  } catch (err) {
    session.isRunning = false
    session.ws.send(JSON.stringify({ type: 'error', data: err instanceof Error ? err.message : 'Failed to start' }))
    session.ws.send(JSON.stringify({ type: 'exit', code: 1 }))
  }
}

async function handleInput(session: ConsoleSession, msg: any) {
  if (!session.process?.stdin || !session.isRunning) return session.ws.send(JSON.stringify({ type: 'error', data: 'Not running' }))
  session.process.stdin.write(msg.data + '\n')
}

async function handleStop(session: ConsoleSession) {
  if (session.process && !session.process.killed) {
    session.process.kill('SIGTERM')
    setTimeout(() => session.process?.kill('SIGKILL'), 1000)
  }
  session.isRunning = false
  session.ws.send(JSON.stringify({ type: 'system', data: 'Stopped' }))
}

setInterval(() => { for (const [id, s] of sessions) if (s.ws.readyState === WebSocket.CLOSED) cleanupSession(id) }, 30000)

export function closeAllSessions() {
  for (const id of sessions.keys()) cleanupSession(id)
}

export function getSessionCount(): number {
  return sessions.size
}

export function createConsoleWebSocketServer(port?: number): WebSocketServer {
  const wss = new WebSocketServer(port ? { port } : undefined)
  setupConsoleWebSocket(wss)
  return wss
}

export function cleanup() {
  closeAllSessions()
}

export const getSessionsSnapshot = () => new Map(sessions)

export function healthCheck() {
  return { healthy: true, sessions: sessions.size, timestamp: new Date().toISOString() }
}

export function getSessionInfo() {
  return { count: sessions.size, ids: Array.from(sessions.keys()) }
}

process.on('exit', closeAllSessions)
process.on('SIGTERM', closeAllSessions)
process.on('SIGINT', closeAllSessions)

console.log('Console WebSocket module loaded - Active sessions:', sessions.size)
