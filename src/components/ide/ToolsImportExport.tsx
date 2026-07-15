import { useRef } from 'react'
import { Download, Upload } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useIdeStore } from '@/stores/ideStore'

export default function ToolsImportExport() {
  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const loadSnapshot = useIdeStore((s) => s.loadSnapshot)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const exportSnapshot = () => {
    const payload = {
      v: 1,
      files,
      entry: activePath,
      stdin: useIdeStore.getState().stdin,
      settings: useIdeStore.getState().settings,
      compiler: useIdeStore.getState().compiler,
    }
    const json = JSON.stringify(payload, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'cpp-ide-project.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const importSnapshot = async (file: File) => {
    const text = await file.text()
    const parsed = JSON.parse(text) as {
      v?: number
      files?: Array<{ path: string; content: string }>
      entry?: string
      stdin?: string
      settings?: unknown
      compiler?: unknown
    }
    if (parsed?.v !== 1 || !Array.isArray(parsed.files) || parsed.files.length === 0) return
    const safeFiles = parsed.files
      .filter((f) => !!f && typeof f.path === 'string' && typeof f.content === 'string')
      .slice(0, 32)
    if (!safeFiles.length) return

    loadSnapshot({
      files: safeFiles,
      entry: typeof parsed.entry === 'string' ? parsed.entry : undefined,
      stdin: typeof parsed.stdin === 'string' ? parsed.stdin : '',
      settings: typeof parsed.settings === 'object' && parsed.settings ? (parsed.settings as any) : {},
      compiler: typeof parsed.compiler === 'object' && parsed.compiler ? (parsed.compiler as any) : {},
    })
  }

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold text-[color:var(--text)]">Project</div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={exportSnapshot}
          className={cn(
            'inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition',
            'border-[color:var(--border)] bg-[color:var(--panel)] text-[color:var(--text)] hover:bg-[color:var(--panel-2)]',
          )}
        >
          <Download size={16} />
          Download JSON
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            'inline-flex items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition',
            'border-[color:var(--border)] bg-[color:var(--panel)] text-[color:var(--text)] hover:bg-[color:var(--panel-2)]',
          )}
        >
          <Upload size={16} />
          Upload JSON
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            await importSnapshot(f)
            e.target.value = ''
          }}
        />
      </div>
      <div className="text-xs text-[color:var(--muted)]">
        Import/export includes files, settings, compiler options, and stdin.
      </div>
    </div>
  )
}

