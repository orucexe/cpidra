import { useMemo, useRef, useState } from 'react'
import { FileCode2, Trash2, Pencil, FolderOpenDot, Plus, Upload } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { cn } from '@/lib/utils'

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

export default function Explorer(props: {
  onNewFile: () => void
  showHeader?: boolean
  onCollapse?: () => void
}) {
  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const setActive = useIdeStore((s) => s.setActive)
  const renameFile = useIdeStore((s) => s.renameFile)
  const deleteFile = useIdeStore((s) => s.deleteFile)
  const ensureFile = useIdeStore((s) => s.ensureFile)
  const updateContent = useIdeStore((s) => s.updateContent)
  const setRunError = useIdeStore((s) => s.setRunError)

  const [renaming, setRenaming] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const uploadRef = useRef<HTMLInputElement | null>(null)

  const uploadTextFile = async (file: File) => {
    if (file.size > 512_000) {
      setRunError('Upload is too large.')
      return
    }
    const name = file.name.replace(/\\/g, '/').split('/').pop() ?? ''
    const trimmed = name.trim()
    const idx = trimmed.lastIndexOf('.')
    const ext = idx > 0 ? trimmed.slice(idx + 1).toLowerCase() : ''
    if (!trimmed || !ext || !ALLOWED_EXTENSIONS.has(ext)) {
      setRunError('Unsupported upload file type.')
      return
    }
    const text = await file.text()
    if (text.includes('\u0000')) {
      setRunError('Binary files are not allowed.')
      return
    }
    if (files.some((f) => f.path === trimmed)) {
      setRunError('A file with the same name already exists.')
      return
    }
    ensureFile(trimmed)
    updateContent(trimmed, text)
    setActive(trimmed)
  }

  const sorted = useMemo(
    () => [...files].sort((a, b) => a.path.localeCompare(b.path)),
    [files],
  )

  return (
    <div className="h-full flex flex-col">
      {props.showHeader === false ? null : (
        <div className="flex items-center justify-between px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)] h-9 glass">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-[color:var(--accent-2)] uppercase">
            <FolderOpenDot size={12} className="text-[color:var(--accent-2)]" />
            Files
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => uploadRef.current?.click()}
              className="btn-compact !px-2 !py-1"
              title="Upload"
            >
              <Upload size={12} />
            </button>
            <input
              ref={uploadRef}
              type="file"
              accept=".cpp,.cc,.cxx,.h,.hpp,.py,.txt,.md,.js,.jsx,.ts,.tsx,.html,.css,.xml,.toml,.env,.sql,.json,.yml,.yaml,.csv,.tsv,.in,.out,.log,.cfg,.ini,text/plain,text/markdown,application/json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                await uploadTextFile(f)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              onClick={props.onNewFile}
              className="btn-compact !px-2 !py-1"
              title="New File"
            >
              <Plus size={12} />
            </button>
            {props.onCollapse ? (
              <button
                type="button"
                onClick={props.onCollapse}
                className="btn-compact !px-2 !py-1"
                title="Collapse"
              >
                ⟨
              </button>
            ) : null}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-auto px-1 py-2">
        {sorted.map((f) => {
          const active = f.path === activePath
          const isRenaming = renaming === f.path
          return (
            <div key={f.path} className="group flex items-center gap-1.5 px-2 py-1">
              <button
                type="button"
                onClick={() => setActive(f.path)}
                className={cn(
                  'flex-1 min-w-0 flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-all duration-200',
                  active
                    ? 'bg-[color:var(--panel)] text-[color:var(--text)] border border-[color:var(--accent-2)]/40 shadow-[0_0_8px_rgba(74,222,128,0.12)]'
                    : 'hover:bg-[color:var(--panel)]/50 text-[color:var(--muted)] hover:text-[color:var(--text)] border border-transparent',
                )}
                title={f.path}
              >
                <FileCode2 size={14} className={active ? 'text-[color:var(--accent-2)]' : 'text-[color:var(--faint)]'} />
                {isRenaming ? (
                  <input
                    autoFocus
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => {
                      const next = draft.trim()
                      if (next && next !== f.path) renameFile(f.path, next)
                      setRenaming(null)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                      if (e.key === 'Escape') setRenaming(null)
                    }}
                    className="w-full bg-transparent outline-none font-medium text-[color:var(--text)]"
                  />
                ) : (
                  <span className="truncate font-medium">{f.path}</span>
                )}
              </button>

              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                <button
                  type="button"
                  onClick={() => {
                    setRenaming(f.path)
                    setDraft(f.path)
                  }}
                  className="rounded p-1 text-[color:var(--faint)] hover:text-[color:var(--accent-2)] hover:bg-[color:var(--panel)] transition-all duration-200"
                  title="Rename"
                >
                  <Pencil size={12} />
                </button>
                <button
                  type="button"
                  onClick={() => deleteFile(f.path)}
                  className="rounded p-1 text-[color:var(--faint)] hover:text-[color:var(--danger)] hover:bg-[color:var(--panel)] transition-all duration-200"
                  title="Delete"
                >
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
