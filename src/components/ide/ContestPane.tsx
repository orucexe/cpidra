import { useState, useCallback, useEffect } from 'react'
import {
  Trophy,
  Unlink,
  Send,
  CheckCircle,
  XCircle,
  Clock,
  AlertCircle,
  Settings,
  Play,
  Pause,
  RotateCcw,
  FileText,
  List,
  Loader2,
  RefreshCw,
  ExternalLink,
  Terminal,
  X,
  ChevronRight,
  LogOut,
} from 'lucide-react'
import { useContestStore } from '@/stores/contestStore'
import { useIdeStore } from '@/stores/ideStore'
import { cn } from '@/lib/utils'

type Props = {
  onClose?: () => void
}

export default function ContestPane(props: Props) {
  const {
    platform,
    contestUrl,
    contestId,
    problems,
    connected,
    activeProblemId,
    submissions,
    cookies,
    started,
    timeLeft,
    timerActive,
    durationMinutes,
    problemStatements,

    connect,
    selectProblem,
    submit,
    disconnect,
    startContest,
    toggleTimer,
    resetTimer,
    tick,
    fetchStatement,
  } = useContestStore()

  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const compilerStandard = useIdeStore((s) => s.compiler.standard)

  const [urlInput, setUrlInput] = useState('')
  const [isConnecting, setIsConnecting] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [durationInput, setDurationInput] = useState(120)
  const [activeTab, setActiveTab] = useState<'statement' | 'submissions'>(
    activeProblemId ? 'statement' : 'submissions',
  )

  // Timer tick effect
  useEffect(() => {
    if (!timerActive || timeLeft <= 0) return
    const interval = setInterval(() => {
      tick()
    }, 1000)
    return () => clearInterval(interval)
  }, [timerActive, timeLeft, tick])

  const handleConnect = useCallback(async () => {
    if (!urlInput.trim()) {
      setError('Please enter a contest URL')
      return
    }

    setIsConnecting(true)
    setError(null)

    try {
      await connect(urlInput.trim())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setIsConnecting(false)
    }
  }, [urlInput, connect])

  const handleSubmit = useCallback(async () => {
    if (!activeProblemId) {
      setError('Please select a problem first')
      return
    }

    const activeFile = files.find((f) => f.path === activePath)
    if (!activeFile) {
      setError('No active file to submit')
      return
    }

    const ext = activePath.split('.').pop()?.toLowerCase()
    const validExtensions = ['cpp', 'cc', 'cxx', 'py', 'c', 'java']
    if (!ext || !validExtensions.includes(ext)) {
      setError('Invalid file type. Please use .cpp, .cc, .cxx, .py, .c, or .java files')
      return
    }

    let language = 'cpp17'
    if (ext === 'py') language = 'python3'
    else if (ext === 'c') language = 'c'
    else if (ext === 'java') language = 'java'
    else if (ext === 'cpp' || ext === 'cc' || ext === 'cxx') {
      language = compilerStandard === 'c++20' ? 'cpp20' : 'cpp17'
    }

    setIsSubmitting(true)
    setError(null)

    try {
      await submit(activeFile.content, language)
      setActiveTab('submissions')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setIsSubmitting(false)
    }
  }, [activeProblemId, files, activePath, compilerStandard, submit])

  const handleDisconnect = useCallback(() => {
    disconnect()
    setUrlInput('')
    setError(null)
  }, [disconnect])

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = seconds % 60
    return [
      h.toString().padStart(2, '0'),
      m.toString().padStart(2, '0'),
      s.toString().padStart(2, '0'),
    ].join(':')
  }

  const getVerdictColor = (verdict: string) => {
    if (verdict === 'Accepted') return 'text-green-400'
    if (verdict.includes('Wrong')) return 'text-red-400'
    if (verdict.includes('Time Limit')) return 'text-orange-400'
    if (verdict.includes('Memory Limit')) return 'text-purple-400'
    if (verdict.includes('Runtime Error')) return 'text-yellow-400'
    if (verdict.includes('Compilation')) return 'text-blue-400'
    if (verdict.includes('In queue') || verdict.includes('Running')) return 'text-gray-400'
    return 'text-gray-400'
  }

  const getVerdictIcon = (verdict: string) => {
    if (verdict === 'Accepted') return <CheckCircle size={14} className="text-green-400" />
    if (verdict.includes('Wrong') || verdict.includes('Runtime') || verdict.includes('Time Limit') || verdict.includes('Memory Limit'))
      return <XCircle size={14} className="text-red-400" />
    if (verdict.includes('In queue') || verdict.includes('Running'))
      return <Clock size={14} className="text-gray-400 animate-pulse" />
    return <AlertCircle size={14} className="text-gray-400" />
  }

  // ======================= DISCONNECTED STATE =======================
  if (!connected) {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-yellow-500/15 flex items-center justify-center">
              <Trophy size={15} className="text-yellow-400" />
            </div>
            <span className="text-sm font-bold text-[color:var(--text)]">Contest Mode</span>
          </div>
          {props.onClose && (
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-md p-1.5 text-[color:var(--muted)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--text)] transition"
              title="Close panel"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-auto p-4 space-y-5">
          {/* Intro */}
          <div className="text-xs text-[color:var(--muted)] leading-relaxed space-y-2">
            <p>
              Connect to a Codeforces contest to browse problems, view statements, submit
              solutions, and track verdicts — all from inside the IDE.
            </p>
            {!cookies.trim() && (
              <div className="flex items-start gap-2 p-3 rounded-lg border border-amber-500/20 bg-amber-500/5 text-amber-300">
                <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-xs font-semibold mb-0.5">Cookies not configured</strong>
                  <span className="text-[10px] opacity-80">
                    For best results, add your Codeforces session cookies in{' '}
                    <button
                      type="button"
                      onClick={() => {
                        // Open settings — we dispatch a custom event or use dialog
                        document.dispatchEvent(new CustomEvent('open-settings'))
                      }}
                      className="underline hover:text-amber-200"
                    >
                      Settings
                    </button>
                    . Without cookies, Cloudflare may block requests.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* URL Input */}
          <div className="space-y-2">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted)]">
              Contest URL
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConnect()}
                placeholder="https://codeforces.com/contest/1234"
                className={cn(
                  'flex-1 rounded-lg border px-3.5 py-2.5 text-xs outline-none transition-all duration-200',
                  'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                  'focus:border-[color:var(--accent-2)] focus:shadow-[0_0_0_3px_rgba(74,222,128,0.15)]',
                  'placeholder:text-[color:var(--faint)]',
                )}
                spellCheck={false}
              />
              <button
                type="button"
                onClick={handleConnect}
                disabled={isConnecting || !urlInput.trim()}
                className={cn(
                  'px-5 py-2.5 rounded-lg text-xs font-bold transition-all duration-200',
                  'bg-[color:var(--accent-2)] text-black hover:opacity-90 hover:shadow-[0_0_16px_rgba(74,222,128,0.25)]',
                  'disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none',
                  'flex items-center gap-2',
                )}
              >
                {isConnecting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    <Terminal size={14} />
                    Connect
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg border border-[color:var(--danger)]/20 bg-[color:var(--danger)]/8 text-[color:var(--danger)] text-xs">
              <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError(null)} className="hover:opacity-75 flex-shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {/* Quick links */}
          <div className="flex flex-wrap gap-2 pt-2">
            {urlInput.trim() && (
              <a
                href={urlInput.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-[11px] text-[color:var(--accent-2)] hover:underline"
              >
                <ExternalLink size={11} />
                Open in browser
              </a>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ======================= SETUP STATE (Connected but not started) =======================
  if (connected && !started) {
    return (
      <div className="flex-1 min-h-0 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-yellow-500/15 flex items-center justify-center">
              <Trophy size={15} className="text-yellow-400" />
            </div>
            <div>
              <span className="text-sm font-bold text-[color:var(--text)]">Contest #{contestId}</span>
              <div className="text-[10px] text-[color:var(--muted)]">{problems.length} problems loaded</div>
            </div>
          </div>
          {props.onClose && (
            <button
              type="button"
              onClick={props.onClose}
              className="rounded-md p-1.5 text-[color:var(--muted)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--text)] transition"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-auto flex flex-col items-center justify-center p-8 gap-6 text-center bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-from)_0%,_transparent_70%)] from-yellow-500/5">
          <div className="w-16 h-16 rounded-2xl bg-yellow-500/10 flex items-center justify-center animate-bounce">
            <Trophy size={32} className="text-yellow-400" />
          </div>

          <div className="space-y-2">
            <h3 className="text-base font-bold text-[color:var(--text)]">Ready to Roll!</h3>
            <p className="text-xs text-[color:var(--muted)] max-w-xs mx-auto leading-relaxed">
              Successfully connected! Set your contest duration below and click{' '}
              <strong className="text-[color:var(--accent-2)]">Start Contest</strong> to begin the timer.
            </p>
          </div>

          {/* Problems preview */}
          <div className="flex flex-wrap justify-center gap-1.5 max-w-xs">
            {problems.map((p) => (
              <span
                key={p.id}
                className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[color:var(--panel-3)] text-[color:var(--accent)] border border-[color:var(--border)]"
              >
                {p.id}
              </span>
            ))}
          </div>

          {/* Duration */}
          <div className="flex flex-col gap-3 items-center w-full max-w-xs">
            <label className="text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted)]">
              Duration
            </label>
            <div className="flex gap-2 w-full">
              <select
                value={durationInput}
                onChange={(e) => setDurationInput(Number(e.target.value))}
                className={cn(
                  'flex-1 rounded-lg border px-3 py-2.5 text-xs outline-none transition',
                  'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                  'focus:border-[color:var(--accent-2)]',
                )}
              >
                <option value={30}>30 minutes</option>
                <option value={60}>1 hour</option>
                <option value={90}>1.5 hours</option>
                <option value={120}>2 hours</option>
                <option value={180}>3 hours</option>
                <option value={240}>4 hours</option>
                <option value={300}>5 hours</option>
              </select>
              <input
                type="number"
                value={durationInput}
                onChange={(e) => setDurationInput(Math.max(1, Number(e.target.value)))}
                className={cn(
                  'w-20 rounded-lg border px-3 py-2.5 text-xs outline-none transition',
                  'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                  'focus:border-[color:var(--accent-2)]',
                )}
              />
              <span className="flex items-center text-[11px] text-[color:var(--muted)] font-medium">min</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => startContest(durationInput)}
            className={cn(
              'px-8 py-3 rounded-xl text-sm font-bold transition-all duration-200',
              'bg-gradient-to-r from-[color:var(--accent-2)] to-emerald-400 text-black',
              'hover:shadow-[0_0_24px_rgba(74,222,128,0.3)] hover:scale-[1.02]',
              'active:scale-[0.98]',
              'flex items-center gap-2',
            )}
          >
            <Play size={16} />
            Start Contest
          </button>

          <button
            type="button"
            onClick={handleDisconnect}
            className="text-[11px] text-[color:var(--muted)] hover:text-[color:var(--danger)] transition flex items-center gap-1.5"
          >
            <Unlink size={11} />
            Disconnect
          </button>
        </div>
      </div>
    )
  }

  // ======================= ACTIVE CONTEST STATE =======================
  const activeStatement = activeProblemId ? problemStatements[activeProblemId] : null

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Header with Timer */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy size={14} className="text-yellow-400 flex-shrink-0" />
          <span className="text-xs font-bold text-[color:var(--text)] truncate">
            {platform === 'codeforces' ? 'CF' : platform} #{contestId}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Timer */}
          <div
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-bold border transition-all',
              timeLeft <= 600
                ? 'bg-[color:var(--danger)]/10 border-[color:var(--danger)]/30 text-[color:var(--danger)] animate-pulse'
                : timeLeft <= 1800
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                  : 'bg-[color:var(--panel-2)] border-[color:var(--border)] text-[color:var(--text)]',
            )}
          >
            <Clock size={11} />
            <span>{timeLeft > 0 ? formatTime(timeLeft) : "Time's Up!"}</span>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={toggleTimer}
              className="rounded p-1 text-[color:var(--muted)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--text)] transition"
              title={timerActive ? 'Pause Timer' : 'Resume Timer'}
            >
              {timerActive ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <button
              type="button"
              onClick={resetTimer}
              className="rounded p-1 text-[color:var(--muted)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--text)] transition"
              title="Reset Timer"
            >
              <RotateCcw size={12} />
            </button>
          </div>

          {/* New Contest button - disconnects so you can enter a different contest */}
          <button
            type="button"
            onClick={handleDisconnect}
            className="rounded-md px-2 py-1 text-[10px] font-semibold text-[color:var(--muted)] hover:text-[color:var(--danger)] hover:bg-[color:var(--danger)]/8 transition flex items-center gap-1"
            title="Disconnect & enter new contest"
          >
            <LogOut size={11} />
            New Contest
          </button>

          {props.onClose && (
            <button
              type="button"
              onClick={props.onClose}
              className="rounded p-1 text-[color:var(--muted)] hover:bg-[color:var(--panel-hover)] hover:text-[color:var(--text)] transition"
              title="Close panel"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* LEFT: Problem List */}
        <div className="w-52 border-r border-[color:var(--border)] bg-[color:var(--panel)] flex flex-col flex-shrink-0">
          <div className="px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
            <div className="text-[10px] font-bold text-[color:var(--muted)] uppercase tracking-wider flex items-center gap-1.5">
              <List size={10} />
              Problems
              <span className="ml-auto text-[10px] font-mono font-bold bg-[color:var(--panel-2)] px-1.5 rounded">
                {problems.length}
              </span>
            </div>
          </div>
          <div className="flex-1 overflow-auto py-1">
            {problems.map((problem) => {
              const stmt = problemStatements[problem.id]
              const isActive = activeProblemId === problem.id
              const hasLoaded = stmt?.html && !stmt.loading
              const hasError = stmt?.error
              const isLoading = stmt?.loading
              const hasSubmissions = submissions.filter((s) => s.problemId === problem.id).length > 0
              const lastVerdict = submissions
                .filter((s) => s.problemId === problem.id)
                .sort((a, b) => b.timestamp - a.timestamp)[0]
              const isAccepted = lastVerdict?.verdict === 'Accepted'

              return (
                <button
                  key={problem.id}
                  type="button"
                  onClick={() => selectProblem(problem.id)}
                  className={cn(
                    'w-full text-left px-3 py-2.5 text-xs transition-all duration-150 border-l-2',
                    'hover:bg-[color:var(--panel-3)]',
                    isActive
                      ? 'bg-[color:var(--accent-2)]/8 border-l-[color:var(--accent-2)]'
                      : 'border-l-transparent',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'font-mono font-bold text-xs',
                        isActive
                          ? 'text-[color:var(--accent-2)]'
                          : isAccepted
                            ? 'text-green-400'
                            : 'text-[color:var(--accent)]',
                      )}
                    >
                      {problem.id}
                    </span>
                    <span className="truncate text-[11px] text-[color:var(--text)]">{problem.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    {isLoading && <Loader2 size={10} className="text-[color:var(--accent-2)] animate-spin" />}
                    {hasLoaded && <FileText size={10} className="text-[color:var(--accent-2)]" />}
                    {hasError && <AlertCircle size={10} className="text-[color:var(--danger)]" />}
                    {!stmt && !isLoading && <ChevronRight size={10} className="text-[color:var(--faint)]" />}
                    {isAccepted && <CheckCircle size={10} className="text-green-400" />}
                    {hasSubmissions && !isAccepted && (
                      <span className="text-[9px] text-[color:var(--faint)]">
                        {submissions.filter((s) => s.problemId === problem.id).length}
                      </span>
                    )}
                  </div>
                </button>
              )
            })}
          </div>

          {/* Disconnect button */}
          <div className="p-2 border-t border-[color:var(--border)]">
            <button
              type="button"
              onClick={handleDisconnect}
              className="w-full rounded-md py-1.5 text-[10px] font-semibold text-[color:var(--muted)] hover:text-[color:var(--danger)] hover:bg-[color:var(--danger)]/8 transition flex items-center justify-center gap-1.5"
            >
              <Unlink size={10} />
              Disconnect
            </button>
          </div>
        </div>

        {/* RIGHT: Content */}
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Top bar with tabs + submit */}
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('statement')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1.5',
                  activeTab === 'statement'
                    ? 'bg-[color:var(--panel)] text-[color:var(--text)] border border-[color:var(--border)] shadow-sm'
                    : 'text-[color:var(--muted)] hover:text-[color:var(--text)]',
                )}
              >
                <FileText size={12} />
                Statement
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('submissions')}
                className={cn(
                  'rounded-md px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1.5',
                  activeTab === 'submissions'
                    ? 'bg-[color:var(--panel)] text-[color:var(--text)] border border-[color:var(--border)] shadow-sm'
                    : 'text-[color:var(--muted)] hover:text-[color:var(--text)]',
                )}
              >
                <List size={12} />
                Submissions
                {submissions.length > 0 && (
                  <span className="text-[10px] bg-[color:var(--panel-2)] px-1.5 rounded-full font-mono">
                    {submissions.length}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting || !activeProblemId}
              className={cn(
                'flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all duration-200',
                'bg-gradient-to-r from-[color:var(--accent-2)] to-emerald-400 text-black',
                'hover:shadow-[0_0_16px_rgba(74,222,128,0.25)]',
                'disabled:opacity-40 disabled:cursor-not-allowed disabled:shadow-none',
              )}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send size={12} />
                  Submit
                </>
              )}
            </button>
          </div>

          {/* Error banner */}
          {error && (
            <div className="px-3 py-2 text-xs text-[color:var(--danger)] bg-[color:var(--danger)]/10 border-b border-[color:var(--border)] flex items-center gap-2">
              <AlertCircle size={14} className="flex-shrink-0" />
              <span className="flex-1">{error}</span>
              <button type="button" onClick={() => setError(null)} className="hover:opacity-75 flex-shrink-0">
                <X size={12} />
              </button>
            </div>
          )}

          {/* Tab Content */}
          <div className="flex-1 min-h-0 overflow-auto">
            {/* Statement Tab */}
            {activeTab === 'statement' ? (
              !activeProblemId ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-xs text-[color:var(--muted)] p-8 text-center">
                  <div className="w-12 h-12 rounded-xl bg-[color:var(--panel-3)] flex items-center justify-center">
                    <FileText size={24} className="opacity-40" />
                  </div>
                  <div>
                    <div className="font-semibold text-[color:var(--text)] mb-1">Select a Problem</div>
                    <div className="text-[11px] text-[color:var(--muted)]">
                      Click on a problem from the list to view its statement and submit solutions
                    </div>
                  </div>
                </div>
              ) : activeStatement?.loading ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-xs text-[color:var(--muted)]">
                  <Loader2 className="animate-spin text-[color:var(--accent-2)]" size={22} />
                  <span>Loading problem statement...</span>
                </div>
              ) : activeStatement?.error ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 p-8 text-center">
                  <AlertCircle className="text-[color:var(--danger)]" size={22} />
                  <div className="text-xs text-[color:var(--danger)] max-w-xs break-words">
                    {activeStatement.error}
                  </div>
                  <button
                    type="button"
                    onClick={() => fetchStatement(activeProblemId)}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold bg-[color:var(--panel-3)] text-[color:var(--text)] hover:bg-[color:var(--panel-hover)] border border-[color:var(--border)] transition"
                  >
                    <RefreshCw size={12} /> Retry
                  </button>
                </div>
              ) : (
                <div
                  className="problem-statement-viewer px-4 py-3 select-text overflow-auto text-sm leading-relaxed"
                  style={{ fontSize: '13px' }}
                  dangerouslySetInnerHTML={{ __html: activeStatement?.html || '' }}
                  ref={(el) => {
                    if (el && typeof window !== 'undefined' && (window as any).MathJax?.typesetPromise) {
                      (window as any).MathJax.typesetPromise([el])
                    }
                  }}
                />
              )
            ) : (
              /* Submissions Tab */
              submissions.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full gap-3 text-xs text-[color:var(--muted)] p-8 text-center">
                  <div className="w-12 h-12 rounded-xl bg-[color:var(--panel-3)] flex items-center justify-center">
                    <List size={24} className="opacity-40" />
                  </div>
                  <div>
                    <div className="font-semibold text-[color:var(--text)] mb-1">No Submissions Yet</div>
                    <div className="text-[11px] text-[color:var(--muted)]">
                      Select a problem, write your solution in the editor, and click Submit
                    </div>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[color:var(--border)]">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className={cn(
                        'flex items-center gap-3 px-3 py-2.5 transition-all duration-150',
                        'hover:bg-[color:var(--panel-3)]',
                        sub.verdict === 'Accepted' && 'bg-green-500/5',
                        sub.verdict.includes('Wrong') && 'bg-red-500/5',
                      )}
                    >
                      <div className="flex-shrink-0">{getVerdictIcon(sub.verdict)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[color:var(--accent)]">
                            {sub.problemId}
                          </span>
                          <span className={cn('text-xs font-semibold', getVerdictColor(sub.verdict))}>
                            {sub.verdict}
                          </span>
                        </div>
                        <div className="text-[10px] text-[color:var(--muted)] mt-0.5 flex items-center gap-2">
                          <span className="font-mono">#{sub.id}</span>
                          {sub.timeMs !== undefined && (
                            <span className="flex items-center gap-1">
                              <Clock size={9} />
                              {sub.timeMs}ms
                            </span>
                          )}
                          {sub.memoryKb !== undefined && (
                            <span>{Math.round(sub.memoryKb / 1024)}MB</span>
                          )}
                          {sub.polling && (
                            <span className="flex items-center gap-1 text-[color:var(--accent-2)]">
                              <Loader2 size={9} className="animate-spin" />
                              Judging
                            </span>
                          )}
                        </div>
                      </div>
                      {sub.verdict === 'Accepted' && (
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-green-500/15 flex items-center justify-center">
                          <CheckCircle size={14} className="text-green-400" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
