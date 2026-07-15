import { spawn } from 'child_process'
import * as fs from 'fs'
import * as path from 'path'

export type FileInfo = {
  path: string
  content: string
}

export type CompileOptions = {
  entry: string
  standard: string
  optimization: string
  warnings: boolean
}

export type CompileResult = {
  success: boolean
  executable: string | null
  stdout: string
  stderr: string
}

const MAX_FILE_BYTES = 10 * 1024 * 1024

async function runCommand(command: string, args: string[], options: { cwd: string }): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(command, args, {
        cwd: options.cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      })
    } catch (err) {
      resolve({ stdout: '', stderr: err instanceof Error ? err.message : 'Failed to spawn', exitCode: 1 })
      return
    }

    let stdout = ''
    let stderr = ''
    let spawnError = ''

    child.stdout?.on('data', (data) => { stdout += data.toString() })
    child.stderr?.on('data', (data) => { stderr += data.toString() })

    child.on('error', (err: NodeJS.ErrnoException) => {
      spawnError = err.code === 'ENOENT'
        ? `Command not found: "${command}". Is it installed and on PATH?`
        : err.message
    })

    child.on('close', (code) => {
      resolve({
        stdout,
        stderr: spawnError ? `${spawnError}\n${stderr}` : stderr,
        exitCode: code ?? 1,
      })
    })
  })
}

export async function compileProject(files: FileInfo[], options: CompileOptions): Promise<CompileResult> {
  const isWindows = process.platform === 'win32'
  const tempDir = path.dirname(files[0]?.path ?? '/tmp')
  const outputFile = path.join(tempDir, isWindows ? 'output.exe' : 'output')

  // Write all files
  for (const file of files) {
    const abs = file.path
    await fs.promises.mkdir(path.dirname(abs), { recursive: true })
    const buf = Buffer.from(file.content, 'utf-8')
    await fs.promises.writeFile(abs, buf.subarray(0, Math.min(buf.length, MAX_FILE_BYTES)))
  }

  const entryPath = path.join(tempDir, options.entry)

  // Compile with g++
  const compileArgs = [
    entryPath,
    '-o', outputFile,
    `-std=${options.standard}`,
    `-O${options.optimization.replace('O', '')}`,
    options.warnings ? '-Wall' : '-w',
  ]

  const result = await runCommand('g++', compileArgs, { cwd: tempDir })

  if (result.exitCode !== 0) {
    return {
      success: false,
      executable: null,
      stdout: result.stdout,
      stderr: result.stderr || (result.stderr === '' && result.exitCode === 1 ? 'g++ may not be installed or failed to spawn' : ''),
    }
  }

  return {
    success: true,
    executable: outputFile,
    stdout: result.stdout,
    stderr: result.stderr,
  }
}
