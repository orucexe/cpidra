import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { Trash2, Timer, PanelLeft, PanelBottom, MessageSquare, FileText, ListChecks, Trophy } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { useWebSocketConsole } from '@/hooks/useWebSocketConsole'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'
import SamplesPane from '@/components/ide/SamplesPane'

type Props = {
  dock: 'bottom' | 'right'
  onToggleDock?: () => void
}

type ConsoleLine = {
  id: string
  type: 'input' | 'output' | 'error' | 'system'
  content: string
  timestamp: number
}

function TabButton(props: {
  active: boolean
  onClick: () => void
  label: string
  icon: React.ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      disabled={props.disabled}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition-all duration-200',
        props.disabled && 'opacity-40 cursor-not-allowed',
        props.active
          ? 'bg-[color:var(--panel)] text-[color:var(--accent-2)] border-[color:var(--accent-2)]/40 shadow-[0_0_8px_rgba(74,222,128,0.15)]'
          : 'text-[color:var(--muted)] hover:text-[color:var(--text)] hover:bg-[color:var(--panel)] hover:border-[color:var(--accent)]/30',
        props.disabled && 'hover:bg-transparent hover:text-[color:var(--muted)]',
      )}
    >
      {props.icon}
      {props.label}
    </button>
  )
}

export default function TerminalPane(props: Props) {
  const stdin = useIdeStore((s) => s.stdin)
  const setStdin = useIdeStore((s) => s.setStdin)
  const stdinFile = useIdeStore((s) => s.stdinFile)
  const setStdinFile = useIdeStore((s) => s.setStdinFile)
  const files = useIdeStore((s) => s.files)
  const updateContent = useIdeStore((s) => s.updateContent)
  const ensureFile = useIdeStore((s) => s.ensureFile)
  const runState = useIdeStore((s) => s.runState)
  const setRunResult = useIdeStore((s) => s.setRunResult)

  const tab = useIdeStore((s) => s.terminalTab)
  const setTab = useIdeStore((s) => s.setTerminalTab)
  const activePath = useIdeStore((s) => s.activePath)

  const handleMessage = useCallback((msg: any) => {
    if (msg.type === 'output') {
      setConsoleLines((prev) => [...prev, { id: Date.now().toString() + Math.random(), type: 'output', content: msg.data, timestamp: Date.now() }])
    } else if (msg.type === 'error' || msg.type === 'compile_error') {
      setConsoleLines((prev) => [...prev, { id: Date.now().toString() + Math.random(), type: 'error', content: msg.data, timestamp: Date.now() }])
    } else if (msg.type === 'system' && msg.data === 'Running...') {
      setProgramReady(true)
    }
  }, [])

  // WebSocket console
  const { isConnected, isRunning: wsIsRunning, start, sendInput, stop } = useWebSocketConsole(handleMessage)

  // Console mode state
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([])
  const [consoleInput, setConsoleInput] = useState('')
  const [programReady, setProgramReady] = useState(false)
  const consoleEndRef = useRef<HTMLDivElement>(null)
  const consoleContainerRef = useRef<HTMLDivElement>(null)
  const consoleInputRef = useRef<HTMLInputElement>(null)
  const wasRunningRef = useRef(false)
  const hasStartedRef = useRef(false)

  const outputText = useMemo(() => {
    return runState.run?.stdout?.trim() || ''
  }, [runState.run?.stdout])

  const runtimeError = useMemo(() => {
    return runState.run?.stderr?.trim() || ''
  }, [runState.run?.stderr])

  const compileText = useMemo(() => {
    const lines: string[] = []
    if (runState.compile?.stdout) lines.push(runState.compile.stdout)
    if (runState.compile?.stderr) lines.push(runState.compile.stderr)
    return lines.join('\n').trim()
  }, [runState.compile?.stderr, runState.compile?.stdout])

  useEffect(() => {
    ensureFile('output.txt')
    updateContent('output.txt', outputText ? `${outputText}\n` : '')
  }, [ensureFile, outputText, updateContent])

  // Auto-scroll console to bottom
  useEffect(() => {
    if (consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [consoleLines])

  // Handle run button - start WebSocket session
  useEffect(() => {
    if (runState.status === 'running' && isConnected && !wsIsRunning && tab === 'console' && !hasStartedRef.current) {
      hasStartedRef.current = true

      const runnable = (p: string) => /\.(py|cpp|cc|cxx)$/i.test(p)

      // Active file must be runnable
      if (!runnable(activePath)) {
        setConsoleLines((prev) => [...prev, { id: Date.now().toString(), type: 'error', content: 'Cannot run this file. Open a .cpp or .py file to run it.', timestamp: Date.now() }])
        setRunResult({ compile: { success: false, stdout: '', stderr: 'Cannot run this file. Open a .cpp or .py file to run it.' }, run: undefined })
        return
      }

      const entry = activePath
      const language = entry.toLowerCase().endsWith('.py') ? 'python' : 'cpp'
      const fileList = files.map((f) => ({ path: f.path, content: f.content }))
      start(fileList, entry, language)
    }
  }, [runState.status, isConnected, wsIsRunning, tab, files, stdin, start, activePath, setRunResult])

  // Reset state when run finishes
  useEffect(() => {
    if (runState.status === 'idle') {
      hasStartedRef.current = false
      setProgramReady(false)
    }
  }, [runState.status])

  // Sync WebSocket stop -> RunState idle
  useEffect(() => {
    if (wsIsRunning) {
      wasRunningRef.current = true
    } else if (wasRunningRef.current) {
      wasRunningRef.current = false
      if (runState.status === 'running') {
        setRunResult({ compile: { success: true, stdout: '', stderr: '' }, run: undefined })
      }
    }
  }, [wsIsRunning, runState.status, setRunResult])

  // Sync RunState idle -> WebSocket stop (when user clicks Stop in Toolbar)
  useEffect(() => {
    if (runState.status === 'idle' && wsIsRunning) {
      stop()
    }
  }, [runState.status, wsIsRunning, stop])

  // Handle console submit
  const handleConsoleSubmit = useCallback(() => {
    sendInput(consoleInput)
    setConsoleLines((prev) => [...prev, { id: Date.now().toString(), type: 'input', content: consoleInput, timestamp: Date.now() }])
    setConsoleInput('')
  }, [consoleInput, sendInput])

  const clearConsole = useCallback(() => {
    setConsoleLines([])
  }, [])

  const inputError = useMemo(() => {
    const f = stdinFile.trim()
    if (!f) return null
    if (stdin.trim()) return 'Manual input and input file cannot be used together.'
    const match = files.find((x) => x.path === f)
    if (!match) return `Input file not found: ${f}`
    if (match.content.length > 200_000) return 'Input file is too large.'
    return null
  }, [files, stdin, stdinFile])

  const meta = useMemo(() => {
    if (!runState.run) return null
    const parts: string[] = []
    if (runState.run.timedOut) parts.push('timeout')
    if (typeof runState.run.exitCode === 'number') parts.push(`exit ${runState.run.exitCode}`)
    parts.push(`${runState.run.durationMs}ms`)
    return parts.join(' · ')
  }, [runState.run])

  const isVertical = props.dock === 'right'

  // Dock toggle button component
  const DockToggle = () => props.onToggleDock ? (
    <button
      type="button"
      onClick={props.onToggleDock}
      className="btn-compact !px-2 !py-1"
      title={isVertical ? 'Dock to Bottom' : 'Dock to Right'}
    >
      {isVertical ? <PanelBottom size={12} /> : <PanelLeft size={12} />}
    </button>
  ) : null

  return (
    <div className="h-full flex flex-col terminal-transition w-full">
      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Tab Header */}
        <div className="flex items-center justify-between gap-3 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
          <div className="flex items-center gap-2">
            <TabButton
              active={tab === 'console'}
              onClick={() => setTab('console')}
              label="Console"
              icon={<MessageSquare size={12} />}
              disabled={runState.status === 'running'}
            />
            <TabButton
              active={tab === 'text'}
              onClick={() => setTab('text')}
              label="Text I/O"
              icon={<FileText size={12} />}
              disabled={runState.status === 'running'}
            />
            <TabButton
              active={tab === 'samples'}
              onClick={() => setTab('samples')}
              label="Samples"
              icon={<ListChecks size={12} />}
              disabled={runState.status === 'running'}
            />
            {/* Contest tab removed — now accessible via toolbar Trophy button as a side panel */}
            {meta ? (
              <div className="hidden sm:flex items-center gap-1.5 text-[10px] text-[color:var(--muted)] ml-2">
                <Timer size={12} />
                {meta}
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <DockToggle />
            {tab === 'console' && (
              <button
                type="button"
                onClick={clearConsole}
                className="btn-compact !px-2 !py-1"
                title={strings.terminal.clear}
              >
                <Trash2 size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Console Tab - Terminal Style */}
        {tab === 'console' && (
          <div
            ref={consoleContainerRef}
            className="flex-1 min-h-0 bg-[color:var(--panel)] px-3 py-3 font-mono text-xs overflow-auto cursor-text"
            style={{ fontFamily: 'var(--mono-font)' }}
            onClick={() => consoleInputRef.current?.focus()}
          >
            {consoleLines.length === 0 && runState.status !== 'running' ? (
              <div className="text-[color:var(--faint)] italic">
                Console ready. Click Run to start program.
              </div>
            ) : (
              <div>
                {consoleLines.map((line, idx) => {
                  const nextLine = consoleLines[idx + 1]
                  const needsGap = line.type === 'output' && nextLine && nextLine.type === 'input'
                  return (
                    <div
                      key={line.id}
                      className={cn(
                        'whitespace-pre-wrap break-words leading-5',
                        line.type === 'input' && 'text-[color:var(--accent-2)]',
                        line.type === 'output' && 'text-[color:var(--text)]',
                        line.type === 'error' && 'text-[color:var(--danger)]',
                        line.type === 'system' && 'text-[color:var(--muted)] italic',
                        needsGap && 'mb-3',
                      )}
                    >
                      {line.content}
                      {line.type === 'output' && '\n'}
                      {line.type === 'error' && '\n\n'}
                    </div>
                  )
                })}
                {programReady && runState.status === 'running' && (
                  <>
                    {consoleLines.length > 0 && <div className="mt-3" />}
                    <div className="flex items-center gap-1 text-[color:var(--text)] leading-5">
                      <span className="text-[color:var(--accent-2)]">➜</span>
                      <input
                        ref={consoleInputRef}
                        type="text"
                        value={consoleInput}
                        onChange={(e) => setConsoleInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            handleConsoleSubmit()
                          }
                        }}
                        className="flex-1 bg-transparent outline-none text-[color:var(--text)] min-w-0"
                        style={{ fontFamily: 'var(--mono-font)' }}
                        autoFocus
                      />
                    </div>
                  </>
                )}
                <div ref={consoleEndRef} />
              </div>
            )}
          </div>
        )}

        {/* Text I/O Tab - Traditional stdin/stdout */}
        {tab === 'text' && (
          <div className={cn('flex-1 min-h-0 grid', isVertical ? 'grid-rows-2' : 'grid-cols-2')}>
            {/* Input Section */}
            <div className={cn(
              'bg-[color:var(--panel)] flex flex-col',
              isVertical ? 'border-b border-[color:var(--border)]' : 'border-r border-[color:var(--border)]',
            )}>
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
                <div className="text-[11px] font-semibold tracking-wide text-[color:var(--accent-2)] uppercase flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent-2)] shadow-[0_0_6px_rgba(74,222,128,0.6)]" />
                  Standard Input
                </div>
                {inputError ? (
                  <div className="text-[10px] font-semibold text-[color:var(--danger)] truncate">
                    {inputError}
                  </div>
                ) : null}
              </div>

              <div className="px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-2)]">
                <div className="flex items-center gap-2">
                  <select
                    value={stdinFile}
                    onChange={(e) => setStdinFile(e.target.value)}
                    className={cn(
                      'w-full rounded-md border px-2 py-1.5 text-xs outline-none transition-all duration-200',
                      'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                      'focus:border-[color:var(--accent-2)] focus:shadow-[0_0_0_2px_rgba(74,222,128,0.2)]',
                    )}
                  >
                    <option value="">Manual input (type below)</option>
                    {files.map((f) => (
                      <option key={f.path} value={f.path}>
                        {f.path}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="mt-1.5 text-[10px] text-[color:var(--faint)]">
                  Select a file from your workspace to pass as stdin
                </div>
              </div>

              <div className="flex-1 min-h-0 p-3">
                <textarea
                  value={stdin}
                  onChange={(e) => setStdin(e.target.value)}
                  spellCheck={false}
                  disabled={!!stdinFile.trim()}
                  className={cn(
                    'w-full h-full resize-none rounded-md border px-3 py-2 text-xs outline-none transition-all duration-200',
                    'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                    'disabled:opacity-50',
                    'focus:border-[color:var(--accent-2)] focus:shadow-[0_0_0_2px_rgba(74,222,128,0.2)]',
                  )}
                  style={{ fontFamily: 'var(--mono-font)' }}
                  placeholder={strings.terminal.stdinPlaceholder}
                />
              </div>
            </div>

            {/* Output Section */}
            <div className="bg-[color:var(--panel)] flex flex-col">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
                <div className="text-[11px] font-semibold tracking-wide text-[color:var(--accent-2)] uppercase flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent-2)] shadow-[0_0_6px_rgba(74,222,128,0.6)]" />
                  Output
                </div>
              </div>
              <div className="flex-1 overflow-auto px-3 py-3 font-mono text-xs" style={{ fontFamily: 'var(--mono-font)' }}>
                {compileText && (
                  <pre className="text-xs leading-relaxed whitespace-pre-wrap break-words text-[color:var(--danger)] mb-2">
                    {compileText}
                  </pre>
                )}
                {runtimeError && (
                  <pre className="text-xs leading-relaxed whitespace-pre-wrap break-words text-[color:var(--danger)] mb-2">
                    {runtimeError}
                  </pre>
                )}
                <pre className="text-xs leading-relaxed whitespace-pre-wrap break-words text-[color:var(--text)]">
                  {outputText || (compileText || runtimeError ? '' : '—')}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Samples Tab - Fetch problem I/O from online judges */}
        {tab === 'samples' && (
          <div className="flex-1 min-h-0">
            <SamplesPane />
          </div>
        )}

        {/* Contest panel is now available as a side panel (toolbar Trophy button) */}
      </div>
    </div>
  )
}
