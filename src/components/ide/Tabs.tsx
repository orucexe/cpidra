import { X } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { cn } from '@/lib/utils'

export default function Tabs() {
  const openTabs = useIdeStore((s) => s.openTabs)
  const activePath = useIdeStore((s) => s.activePath)
  const setActive = useIdeStore((s) => s.setActive)
  const closeTab = useIdeStore((s) => s.closeTab)

  return (
    <div className="flex items-stretch overflow-auto border-b border-[color:var(--border)] bg-[color:var(--panel-3)] h-9">
      {openTabs.map((p) => {
        const active = p === activePath
        return (
          <div
            key={p}
            className={cn(
              'group flex items-center gap-2 px-3 py-1.5 text-xs border-r border-[color:var(--border)] transition-all duration-200',
              active
                ? 'bg-[color:var(--panel)] text-[color:var(--text)] border-b-2 border-b-[color:var(--accent-2)]'
                : 'text-[color:var(--muted)] hover:text-[color:var(--text)] hover:bg-[color:var(--panel)]/50',
            )}
          >
            <button
              type="button"
              onClick={() => setActive(p)}
              className="max-w-[200px] truncate font-medium"
              title={p}
            >
              {p}
            </button>
            <button
              type="button"
              onClick={() => closeTab(p)}
              className={cn(
                'ml-0.5 rounded p-0.5 transition-all duration-200',
                active
                  ? 'text-[color:var(--faint)] hover:text-[color:var(--danger)] hover:bg-[color:var(--panel-2)]'
                  : 'text-[color:var(--faint)] hover:text-[color:var(--danger)] hover:bg-[color:var(--panel-2)]',
              )}
              aria-label="Close tab"
              title="Close tab"
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
