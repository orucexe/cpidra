import { useMemo, useState } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { encodeShare } from '@/utils/share'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'

type Props = {
  open: boolean
  onClose: () => void
}

export default function ShareDialog(props: Props) {
  const files = useIdeStore((s) => s.files)
  const entry = useIdeStore((s) => s.activePath)
  const [copied, setCopied] = useState(false)

  const url = useMemo(() => {
    const payload = encodeShare({ v: 1, files, entry })
    const u = new URL(window.location.href)
    u.pathname = '/ide'
    u.searchParams.set('p', payload)
    return u.toString()
  }, [entry, files])

  if (!props.open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label={strings.dialogs.close}
        onClick={props.onClose}
      />

      <div className="relative w-full max-w-xl rounded-xl border border-[color:var(--border)] bg-[color:var(--panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3">
          <div className="text-sm font-semibold text-[color:var(--text)]">{strings.share.title}</div>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] p-2 text-[color:var(--muted)] transition hover:bg-[color:var(--panel-3)] hover:text-[color:var(--text)]"
            aria-label={strings.dialogs.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="text-xs text-[color:var(--muted)]">
            {strings.share.hint}
          </div>

          <div className="flex items-stretch gap-2">
            <input
              value={url}
              readOnly
              className={cn(
                'flex-1 rounded-md border px-3 py-2 text-sm outline-none',
                'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
              )}
            />
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(url)
                setCopied(true)
                setTimeout(() => setCopied(false), 900)
              }}
              className={cn(
                'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold transition',
                'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)] hover:bg-[color:var(--panel)]',
              )}
              title={strings.share.copy}
            >
              {copied ? <Check size={16} /> : <Copy size={16} />}
              {copied ? strings.share.copied : strings.share.copy}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
