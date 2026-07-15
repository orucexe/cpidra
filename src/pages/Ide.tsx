import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Explorer from '@/components/ide/Explorer'
import Tabs from '@/components/ide/Tabs'
import EditorPane from '@/components/ide/EditorPane'
import TerminalPane from '@/components/ide/TerminalPane'
import Toolbar from '@/components/ide/Toolbar'
import SettingsDialog from '@/components/ide/SettingsDialog'
import ShareDialog from '@/components/ide/ShareDialog'
import NewFileDialog from '@/components/ide/NewFileDialog'
import ToolsPanel from '@/components/ide/ToolsPanel'
import ContestPane from '@/components/ide/ContestPane'
import { useIdeStore } from '@/stores/ideStore'
import { useContestStore } from '@/stores/contestStore'
import { compileRun } from '@/utils/compileRun'
import { decodeShare } from '@/utils/share'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'

export default function Ide() {
  const [params, setParams] = useSearchParams()
  const importProject = useIdeStore((s) => s.importProject)
  const files = useIdeStore((s) => s.files)
  const entry = useIdeStore((s) => s.activePath)
  const runState = useIdeStore((s) => s.runState)
  const setRunStatus = useIdeStore((s) => s.setRunStatus)
  const setRunResult = useIdeStore((s) => s.setRunResult)
  const setRunError = useIdeStore((s) => s.setRunError)
  const addFile = useIdeStore((s) => s.addFile)
  const stdin = useIdeStore((s) => s.stdin)
  const stdinFile = useIdeStore((s) => s.stdinFile)
  const compiler = useIdeStore((s) => s.compiler)
  const terminalTab = useIdeStore((s) => s.terminalTab)

  const [sidebar, setSidebar] = useState(280)
  const [terminal, setTerminal] = useState(260)
  const [terminalWidth, setTerminalWidth] = useState(400)
  const [terminalDock, setTerminalDock] = useState<'bottom' | 'right'>('bottom')
  const [toolsWidth, setToolsWidth] = useState(420)
  const [cursor, setCursor] = useState({ lineNumber: 1, column: 1 })

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [newFileOpen, setNewFileOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [contestOpen, setContestOpen] = useState(false)
  const [contestWidth, setContestWidth] = useState(360)

  const contestConnected = useContestStore((s) => s.connected)

  // Auto-open contest panel when connected
  useEffect(() => {
    if (contestConnected) setContestOpen(true)
  }, [contestConnected])

  // Listen for 'open-settings' custom event (dispatched from ContestPane)
  useEffect(() => {
    const handler = () => setSettingsOpen(true)
    window.addEventListener('open-settings', handler)
    return () => window.removeEventListener('open-settings', handler)
  }, [])

  const onToggleTerminalDock = () => {
    setTerminalDock((d) => (d === 'bottom' ? 'right' : 'bottom'))
  }

  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const p = params.get('p')
    if (!p) return
    const payload = decodeShare(p)
    if (!payload) return
    importProject({ files: payload.files, entry: payload.entry })
    params.delete('p')
    setParams(params, { replace: true })
  }, [importProject, params, setParams])

  const activeMeta = useMemo(() => {
    const file = files.find((f) => f.path === entry)
    return file ? { path: file.path, lines: file.content.split('\n').length } : null
  }, [entry, files])

  const isRunning = runState.status === 'running'

  const onRun = async () => {
    if (isRunning) return
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac

    setRunStatus('running')

    // The active file must be a runnable source (.cpp, .cc, .cxx, .py) regardless of terminal mode.
    const runnable = (p: string) => /\.(py|cpp|cc|cxx)$/i.test(p)
    if (!runnable(entry)) {
      setRunError('Cannot run this file. Open a .cpp or .py file to run it.')
      return
    }

    if (terminalTab === 'console') {
      return // Delegate running entirely to WebSocket in TerminalPane
    }

    try {
      const stdinManual = stdin
      const stdinFilePath = stdinFile.trim()
      if (stdinFilePath && stdinManual.trim()) {
        setRunError('Choose either manual input OR an input file.')
        return
      }
      let effectiveStdin = stdinManual
      if (stdinFilePath) {
        const f = files.find((x) => x.path === stdinFilePath)
        if (!f) {
          setRunError(`Input file not found: ${stdinFilePath}`)
          return
        }
        if (f.content.length > 200_000) {
          setRunError('Input file is too large.')
          return
        }
        effectiveStdin = f.content
      }

      const preferredEntry = entry
      const language = preferredEntry.toLowerCase().endsWith('.py') ? 'python' : 'cpp'

      const res = await compileRun({
        files,
        entry: preferredEntry,
        stdin: effectiveStdin,
        compiler,
        language,
        signal: ac.signal,
      })
      if (!res.ok) {
        setRunError('Request failed')
        return
      }
      setRunResult({ compile: res.compile, run: res.run })
    } catch (e) {
      if (ac.signal.aborted) {
        setRunError('Stopped')
        return
      }
      setRunError('Network error')
    } finally {
      abortRef.current = null
    }
  }

  const onStop = () => {
    abortRef.current?.abort()
    abortRef.current = null
    // HTTP run sets it via abort signal exception, but WebSocket run needs manual interrupt
    setRunError('Stopped')
  }

  const onResizeSidebar = (delta: number) => {
    setSidebar((v) => Math.max(220, Math.min(420, v + delta)))
  }

  const onResizeTerminal = (delta: number) => {
    setTerminal((v) => Math.max(180, Math.min(520, v + delta)))
  }

  const onResizeTools = (delta: number) => {
    setToolsWidth((v) => Math.max(320, Math.min(720, v + delta)))
  }

  const onResizeContest = (delta: number) => {
    setContestWidth((v) => Math.max(300, Math.min(700, v - delta)))
  }

  const gridColumns = useMemo(() => {
    const sidebarW = sidebarCollapsed ? 56 : sidebar
    const cols = [`${sidebarW}px`, '8px', '1fr']
    if (contestOpen) {
      cols.push('8px')
      cols.push(`${contestWidth}px`)
    }
    if (terminalDock === 'right') {
      cols.push('8px')
      cols.push(`${terminalWidth}px`)
    }
    if (toolsOpen) {
      cols.push('8px')
      cols.push(`${toolsWidth}px`)
    }
    return cols.join(' ')
  }, [sidebarCollapsed, sidebar, contestOpen, contestWidth, terminalDock, terminalWidth, toolsOpen, toolsWidth])

  return (
    <div className="h-screen flex flex-col">
      <Toolbar
        onRun={onRun}
        onStop={onStop}
        onShare={() => setShareOpen(true)}
        onNewFile={() => setNewFileOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenTools={() => setToolsOpen((v) => !v)}
        onToggleContest={() => setContestOpen((v) => !v)}
      />

      <div
        className="flex-1 min-h-0 grid"
        style={{ gridTemplateColumns: gridColumns }}
      >
        {sidebarCollapsed ? (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            className="min-h-0 border-r border-[color:var(--border)] bg-[color:var(--panel-2)] flex flex-col items-center gap-2 py-3 text-[color:var(--muted)] hover:text-[color:var(--accent)] hover:bg-[color:var(--panel)] transition-all duration-200 group"
            title="Open Explorer"
            aria-label="Open Explorer"
          >
            <div className="text-xs font-black group-hover:drop-shadow-[0_0_8px_rgba(168,85,247,0.5)]">≡</div>
            <div style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }} className="text-[10px] font-semibold tracking-widest">
              FILES
            </div>
          </button>
        ) : (
          <div className="min-h-0 border-r border-[color:var(--border)] bg-[color:var(--panel-2)]">
            <Explorer onNewFile={() => setNewFileOpen(true)} onCollapse={() => setSidebarCollapsed(true)} />
          </div>
        )}

        <DragBar
          direction="col"
          onDrag={(dx) => onResizeSidebar(dx)}
          label="Resize panel"
        />

        <div
          className="relative min-h-0 min-w-0 grid"
          style={{
            gridTemplateRows: terminalDock === 'bottom' ? `36px 1fr 8px ${terminal}px` : '36px 1fr',
          }}
        >
          <Tabs />

          <div className="relative flex-1 min-h-0 min-w-0 overflow-hidden border-b border-[color:var(--border)] bg-[color:var(--panel)]">
            <EditorPane onCursor={setCursor} />
          </div>

          {terminalDock === 'bottom' && (
            <>
              <DragBar
                direction="row"
                onDrag={(dy) => onResizeTerminal(-dy)}
                label="Resize terminal"
              />

              <div className="min-h-0 bg-[color:var(--panel)]">
                <TerminalPane dock={terminalDock} onToggleDock={onToggleTerminalDock} />
              </div>
            </>
          )}
        </div>

        {terminalDock === 'right' && (
          <>
            <DragBar
              direction="col"
              onDrag={(dx) => setTerminalWidth((v) => Math.max(280, Math.min(600, v - dx)))}
              label="Resize terminal"
            />
            <div className="relative z-10 flex flex-col min-h-0 bg-[color:var(--panel)] border-l border-[color:var(--border)] overflow-hidden">
              <TerminalPane dock={terminalDock} onToggleDock={onToggleTerminalDock} />
            </div>
          </>
        )}

        {contestOpen && (
          <>
            <DragBar
              direction="col"
              onDrag={(dx) => onResizeContest(dx)}
              label="Resize contest"
            />
            <div className="relative z-10 flex flex-col min-h-0 bg-[color:var(--panel)] border-l border-[color:var(--border)] overflow-hidden">
              <ContestPane onClose={() => setContestOpen(false)} />
            </div>
          </>
        )}

        {toolsOpen && (
          <>
            <DragBar
              direction="col"
              onDrag={(dx) => setToolsWidth((v) => Math.max(300, Math.min(700, v - dx)))}
              label="Resize tools"
            />
            <div className="relative z-10 flex flex-col min-h-0 bg-[color:var(--panel)] border-l border-[color:var(--border)] overflow-hidden">
              <ToolsPanel open={toolsOpen} onClose={() => setToolsOpen(false)} />
            </div>
          </>
        )}
      </div>

      <div className="h-7 flex items-center justify-between gap-3 px-3 border-t border-[color:var(--border)] bg-[color:var(--panel-3)] text-[11px] text-[color:var(--muted)] glass">
        <div className="flex items-center gap-3 min-w-0">
          <span className={cn(
            'font-medium transition-all duration-300',
            isRunning ? 'text-[color:var(--accent)]' : 'text-[color:var(--accent-2)]'
          )}>●</span>
          <div className="truncate">{activeMeta ? activeMeta.path : '—'}</div>
          <div className="hidden sm:block text-[color:var(--faint)]">{`Ln ${cursor.lineNumber}, Col ${cursor.column}`}</div>
        </div>
        <div className="flex items-center gap-2">
          <div
            className={cn(
              'rounded px-2 py-0.5 border text-[10px] font-semibold tracking-wide uppercase transition-all duration-300',
              isRunning
                ? 'text-[color:var(--accent)] border-[color:var(--accent)]/40 shadow-[0_0_8px_rgba(168,85,247,0.3)]'
                : 'text-[color:var(--accent-2)] border-[color:var(--accent-2)]/40 shadow-[0_0_8px_rgba(74,222,128,0.2)]',
            )}
          >
            {isRunning ? 'Running' : 'Ready'}
          </div>
        </div>
      </div>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} />
      <NewFileDialog
        open={newFileOpen}
        onClose={() => setNewFileOpen(false)}
        onCreate={(p) => addFile(p)}
      />
    </div>
  )
}

function DragBar(props: {
  direction: 'col' | 'row'
  onDrag: (delta: number) => void
  label: string
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })

  return (
    <div
      ref={ref}
      role="separator"
      aria-label={props.label}
      className={cn(
        'relative bg-[color:var(--panel-3)]',
        props.direction === 'col'
          ? 'cursor-col-resize border-r border-[color:var(--border)]'
          : 'cursor-row-resize border-b border-[color:var(--border)]',
      )}
      onPointerDown={(e) => {
        dragging.current = true
        last.current = { x: e.clientX, y: e.clientY }
          ; (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (!dragging.current) return
        const dx = e.clientX - last.current.x
        const dy = e.clientY - last.current.y
        last.current = { x: e.clientX, y: e.clientY }
        props.onDrag(props.direction === 'col' ? dx : dy)
      }}
      onPointerUp={() => {
        dragging.current = false
      }}
    >
      <div
        className={cn(
          'absolute inset-0 opacity-0 hover:opacity-100 transition duration-200',
          props.direction === 'col'
            ? 'bg-gradient-to-r from-transparent via-[rgba(168,85,247,0.25)] to-transparent'
            : 'bg-gradient-to-b from-transparent via-[rgba(168,85,247,0.25)] to-transparent',
        )}
      />
    </div>
  )
}
