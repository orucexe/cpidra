import { useState } from 'react'
import { ExternalLink, Info, X, Wand2, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'
import ToolsImportExport from '@/components/ide/ToolsImportExport'
import ToolsInfo from '@/components/ide/ToolsInfo'
import ToolsFormat from '@/components/ide/ToolsFormat'
import ToolsSearchReplace from '@/components/ide/ToolsSearchReplace'

type TabId = 'info' | 'io' | 'format' | 'search'

type Props = {
  open: boolean
  onClose: () => void
}

function TabButton(props: {
  active: boolean
  onClick: () => void
  label: string
  icon: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-semibold transition',
        'border-[color:var(--border)]',
        props.active
          ? 'bg-[color:var(--panel)] text-[color:var(--text)] shadow-[0_0_0_1px_rgba(178,107,255,0.18)]'
          : 'bg-[color:var(--panel-2)] text-[color:var(--muted)] hover:text-[color:var(--text)] hover:bg-[color:var(--panel)]',
      )}
      title={props.label}
    >
      {props.icon}
      {props.label}
    </button>
  )
}

export default function ToolsPanel(props: Props) {
  const [tab, setTab] = useState<TabId>('info')

  if (!props.open) return null

  return (
    <div className="h-full flex flex-col bg-[color:var(--panel-2)]">
      <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <div className="text-xs font-semibold tracking-widest text-[color:var(--muted)]">
          {strings.toolbar.tools.toUpperCase()}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.open('/tools', '_blank', 'noopener,noreferrer')}
            className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] p-2 text-[color:var(--muted)] transition hover:bg-[color:var(--panel)] hover:text-[color:var(--text)]"
            title="Open in new tab"
            aria-label="Open in new tab"
          >
            <ExternalLink size={16} />
          </button>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] p-2 text-[color:var(--muted)] transition hover:bg-[color:var(--panel)] hover:text-[color:var(--text)]"
            title={strings.dialogs.close}
            aria-label={strings.dialogs.close}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <TabButton active={tab === 'info'} onClick={() => setTab('info')} label="Info" icon={<Info size={14} />} />
        <TabButton active={tab === 'format'} onClick={() => setTab('format')} label="Format" icon={<Wand2 size={14} />} />
        <TabButton active={tab === 'search'} onClick={() => setTab('search')} label="Search" icon={<Search size={14} />} />
        <TabButton
          active={tab === 'io'}
          onClick={() => setTab('io')}
          label="Import/Export"
          icon={<span className="text-[12px] font-black leading-none">IO</span>}
        />
      </div>

      <div className="flex-1 overflow-auto p-3">
        {tab === 'info' ? <ToolsInfo /> : null}
        {tab === 'format' ? <ToolsFormat /> : null}
        {tab === 'search' ? <ToolsSearchReplace onGoToMatch={() => { /* no-op in panel */ }} /> : null}
        {tab === 'io' ? <ToolsImportExport /> : null}
      </div>
    </div>
  )
}
