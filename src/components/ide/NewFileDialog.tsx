import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'

type Props = {
  open: boolean
  onClose: () => void
  onCreate: (path: string) => void
}

export default function NewFileDialog(props: Props) {
  const [value, setValue] = useState('main.cpp')
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!props.open) return
    const t = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(t)
  }, [props.open])

  if (!props.open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label={strings.dialogs.close}
        onClick={props.onClose}
      />

      <div className="relative w-full max-w-md rounded-xl border border-[color:var(--border)] bg-[color:var(--panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3">
          <div className="text-sm font-semibold text-[color:var(--text)]">{strings.newFile.title}</div>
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
            {strings.newFile.hint}
          </div>
          <input
            autoFocus
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                props.onCreate(value)
                props.onClose()
              }
            }}
            className={cn(
              'w-full rounded-md border px-3 py-2 text-sm outline-none transition',
              'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
              'focus:shadow-[0_0_0_2px_rgba(178,107,255,0.22)]',
            )}
            placeholder={strings.newFile.placeholder}
            spellCheck={false}
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] px-3 py-2 text-sm font-semibold text-[color:var(--muted)] transition hover:bg-[color:var(--panel-3)] hover:text-[color:var(--text)]"
            >
              {strings.dialogs.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                props.onCreate(value)
                props.onClose()
              }}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] px-3 py-2 text-sm font-semibold text-[color:var(--text)] shadow-[0_0_0_1px_rgba(178,107,255,0.20)] transition hover:bg-[color:var(--panel)]"
            >
              {strings.dialogs.create}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
