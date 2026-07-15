import { useMemo, useState } from 'react'
import { Replace } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useIdeStore } from '@/stores/ideStore'

export default function ToolsSearchReplace(props: {
  onGoToMatch: (path: string, lineNumber: number) => void
}) {
  const files = useIdeStore((s) => s.files)
  const updateContent = useIdeStore((s) => s.updateContent)

  const [search, setSearch] = useState('')
  const [replace, setReplaceValue] = useState('')

  const matches = useMemo(() => {
    const q = search.trim()
    if (!q) return []
    const out: Array<{ path: string; lineNumber: number; preview: string }> = []
    for (const f of files) {
      const lines = f.content.split('\n')
      for (let i = 0; i < lines.length; i++) {
        if (lines[i]!.includes(q)) {
          out.push({ path: f.path, lineNumber: i + 1, preview: lines[i]!.slice(0, 160) })
          if (out.length >= 80) return out
        }
      }
    }
    return out
  }, [files, search])

  const replaceAll = () => {
    const q = search.trim()
    if (!q) return
    const r = replace
    for (const f of files) {
      if (!f.content.includes(q)) continue
      updateContent(f.path, f.content.split(q).join(r))
    }
  }

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold text-[color:var(--text)]">Project search</div>
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className={cn(
          'w-full rounded-md border px-3 py-2 text-sm outline-none transition',
          'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
          'focus:shadow-[0_0_0_2px_rgba(178,107,255,0.22)]',
        )}
        placeholder="Search text…"
        spellCheck={false}
      />

      <div className="flex items-center gap-2">
        <input
          value={replace}
          onChange={(e) => setReplaceValue(e.target.value)}
          className={cn(
            'flex-1 rounded-md border px-3 py-2 text-sm outline-none transition',
            'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
          )}
          placeholder="Replace with…"
          spellCheck={false}
        />
        <button
          type="button"
          onClick={replaceAll}
          className={cn(
            'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition',
            'border-[color:var(--border)] bg-[color:var(--panel)] text-[color:var(--text)] hover:bg-[color:var(--panel-2)]',
          )}
          title="Replace all"
        >
          <Replace size={16} />
          Replace all
        </button>
      </div>

      <div className="text-xs font-semibold text-[color:var(--muted)]">Matches</div>
      <div className="space-y-2">
        {matches.length === 0 ? (
          <div className="text-xs text-[color:var(--muted)]">—</div>
        ) : (
          matches.map((m, idx) => (
            <button
              key={`${m.path}:${m.lineNumber}:${idx}`}
              type="button"
              onClick={() => props.onGoToMatch(m.path, m.lineNumber)}
              className={cn(
                'w-full rounded-lg border border-[color:var(--border)] bg-[color:var(--panel-3)] p-3 text-left transition',
                'hover:bg-[color:var(--panel)]',
              )}
            >
              <div className="text-xs font-semibold text-[color:var(--text)]">
                {m.path} · Ln {m.lineNumber}
              </div>
              <div
                className="mt-1 text-xs text-[color:var(--muted)] whitespace-pre-wrap break-words"
                style={{ fontFamily: 'var(--mono-font)' }}
              >
                {m.preview}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  )
}

