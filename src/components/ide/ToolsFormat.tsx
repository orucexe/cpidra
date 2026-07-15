import { useMemo, useState } from 'react'
import { Wand2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useIdeStore } from '@/stores/ideStore'
import { formatCpp } from '@/utils/format'

export default function ToolsFormat() {
  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const updateContent = useIdeStore((s) => s.updateContent)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const active = useMemo(() => files.find((f) => f.path === activePath), [files, activePath])

  return (
    <div className="space-y-3">
      <div className="text-sm font-semibold text-[color:var(--text)]">clang-format</div>
      <div className="text-xs text-[color:var(--muted)]">
        Formats the current file via the backend (clang-format).
      </div>
      <button
        type="button"
        disabled={!active || busy}
        onClick={async () => {
          if (!active) return
          setBusy(true)
          setError(null)
          const res = await formatCpp({ content: active.content, path: active.path })
          if (res.ok === false) {
            setError(res.stderr ?? 'Format failed')
            setBusy(false)
            return
          }
          updateContent(active.path, res.formatted)
          setBusy(false)
        }}
        className={cn(
          'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition',
          'border-[color:var(--border)] bg-[color:var(--panel)] text-[color:var(--text)]',
          'hover:bg-[color:var(--panel-2)] disabled:opacity-50',
          'shadow-[0_0_0_1px_rgba(178,107,255,0.20)]',
        )}
      >
        <Wand2 size={16} />
        {busy ? 'Formatting…' : 'Format current file'}
      </button>
      {error ? (
        <div className="text-xs text-[color:var(--danger)] whitespace-pre-wrap">{error}</div>
      ) : null}
    </div>
  )
}
