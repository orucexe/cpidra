import type { IdeFile, CompileInfo, RunInfo, CompilerOptions } from '@/stores/ideStore'

export type CompileRunResponse = {
  ok: boolean
  compile: CompileInfo
  run?: RunInfo
}

export async function compileRun(
  args: {
    files: IdeFile[]
    entry: string
    stdin?: string
    compiler?: CompilerOptions
    language?: 'cpp' | 'python'
    signal?: AbortSignal
  },
): Promise<CompileRunResponse> {
  const extraFlags =
    args.compiler?.extraFlags
      ?.split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20) ?? []

  const res = await fetch('/api/compile-run', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      files: args.files.map((f) => ({ path: f.path, content: f.content })),
      entry: args.entry,
      stdin: args.stdin ?? '',
      language: args.language,
      standard: args.compiler?.standard,
      optimization: args.compiler?.optimization,
      warnings: args.compiler?.warnings,
      compilerFlags: extraFlags,
    }),
    signal: args.signal,
  })

  const json = (await res.json()) as CompileRunResponse
  if (!res.ok) {
    return {
      ok: false,
      compile: { success: false, stdout: '', stderr: 'Server error' },
    }
  }
  return json
}
