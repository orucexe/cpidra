import { Trophy, Loader2, AlertCircle, RefreshCw, FileText, ChevronRight, X } from 'lucide-react'
import { useContestStore } from '@/stores/contestStore'
import { cn } from '@/lib/utils'

type Props = {
  onClose?: () => void
}

export default function ContestSolPane(props: Props) {
  const {
    connected,
    started,
    contestId,
    problems,
    activeProblemId,
    problemStatements,
    selectProblem,
    fetchStatement,
  } = useContestStore()

  const activeStatement = activeProblemId ? problemStatements[activeProblemId] : null

  // Show only when connected to contest
  if (!connected) return null

  return (
    <div className="h-full flex flex-col bg-[color:var(--panel-2)]">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <div className="flex items-center gap-2 min-w-0">
          <Trophy size={14} className="text-yellow-400 flex-shrink-0" />
          <span className="text-[11px] font-semibold text-[color:var(--text)] truncate">
            {started ? `Contest #${contestId}` : `Problems`}
          </span>
        </div>
        {props.onClose && (
          <button
            type="button"
            onClick={props.onClose}
            className="btn-compact !p-1 hover:bg-[color:var(--panel-hover)]"
            title="Close panel"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {/* Problem List */}
      <div className="flex-1 min-h-0 overflow-auto">
        <div className="py-1">
          {problems.map((problem) => {
            const stmt = problemStatements[problem.id]
            const isActive = activeProblemId === problem.id
            const hasLoaded = stmt?.html && !stmt.loading
            const hasError = stmt?.error
            const isLoading = stmt?.loading

            return (
              <button
                key={problem.id}
                type="button"
                onClick={() => selectProblem(problem.id)}
                className={cn(
                  'w-full text-left px-3 py-2 text-xs transition-all duration-150',
                  'hover:bg-[color:var(--panel-3)]',
                  isActive
                    ? 'bg-[color:var(--accent-2)]/10 text-[color:var(--accent-2)] border-l-2 border-[color:var(--accent-2)]'
                    : 'text-[color:var(--text)] border-l-2 border-transparent',
                )}
              >
                <div className="flex items-center gap-2">
                  <span className={cn(
                    'font-mono font-bold',
                    isActive ? 'text-[color:var(--accent-2)]' : 'text-[color:var(--accent)]',
                  )}>
                    {problem.id}
                  </span>
                  <span className="truncate text-[color:var(--text)]">
                    {problem.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 mt-1">
                  {isLoading && (
                    <Loader2 size={10} className="text-[color:var(--accent-2)] animate-spin" />
                  )}
                  {hasLoaded && (
                    <FileText size={10} className="text-[color:var(--accent-2)]" />
                  )}
                  {hasError && (
                    <AlertCircle size={10} className="text-[color:var(--danger)]" />
                  )}
                  {!stmt && !isLoading && (
                    <ChevronRight size={10} className="text-[color:var(--faint)]" />
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Statement Preview */}
      {activeProblemId && (
        <div className="border-t border-[color:var(--border)] bg-[color:var(--panel)]">
          <div className="px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
            <div className="text-[10px] font-semibold text-[color:var(--muted)] uppercase">
              Statement
            </div>
          </div>
          <div className="max-h-[300px] overflow-auto">
            {activeStatement?.loading ? (
              <div className="flex items-center justify-center gap-2 p-4 text-xs text-[color:var(--muted)]">
                <Loader2 size={14} className="animate-spin text-[color:var(--accent-2)]" />
                Loading...
              </div>
            ) : activeStatement?.error ? (
              <div className="p-4">
                <div className="text-xs text-[color:var(--danger)] mb-2">
                  {activeStatement.error}
                </div>
                <button
                  type="button"
                  onClick={() => fetchStatement(activeProblemId)}
                  className="btn-compact btn-accent !px-2 !py-1 text-[10px] flex items-center gap-1"
                >
                  <RefreshCw size={10} /> Retry
                </button>
              </div>
            ) : activeStatement?.html ? (
              <div
                className="problem-statement-viewer px-3 py-2 text-xs select-text overflow-auto"
                dangerouslySetInnerHTML={{ __html: activeStatement.html }}
                ref={(el) => {
                  if (el && window.MathJax && (window as any).MathJax?.typesetPromise) {
                    (window as any).MathJax.typesetPromise([el])
                  }
                }}
              />
            ) : (
              <div className="p-4 text-xs text-[color:var(--muted)]">
                No statement loaded
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
