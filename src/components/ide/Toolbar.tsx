import { useMemo } from 'react'
import { Play, Square, Share2, Sun, Moon, Plus, SlidersHorizontal, Wrench, Trophy } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { useContestStore } from '@/stores/contestStore'
import { cn } from '@/lib/utils'

type Props = {
  onRun: () => void
  onStop: () => void
  onShare: () => void
  onNewFile: () => void
  onOpenSettings: () => void
  onOpenTools: () => void
  onToggleContest?: () => void
}

export default function Toolbar(props: Props) {
  const runState = useIdeStore((s) => s.runState)
  const isDark = useIdeStore((s) => s.isDark)
  const toggleTheme = useIdeStore((s) => s.toggleTheme)
  const contestConnected = useContestStore((s) => s.connected)
  const contestStarted = useContestStore((s) => s.started)
  const contestTimeLeft = useContestStore((s) => s.timeLeft)

  const running = runState.status === 'running'
  const runLabel = useMemo(() => (running ? 'Running…' : 'Run'), [running])

  return (
    <div className="flex items-center justify-between gap-3 border-b border-[color:var(--border)] bg-[color:var(--panel-3)] px-3 py-2 h-12">
      {/* Left: Logo + Primary Actions */}
      <div className="flex items-center gap-3">
        {/* Logo */}
        <div className="logo-cpidra mr-2 select-none">cpidra</div>

        {/* Run/Stop - Primary */}
        <button
          type="button"
          onClick={props.onRun}
          disabled={running}
          className="btn-compact btn-accent"
          title={runLabel}
        >
          <Play size={14} className={running ? 'animate-pulse' : ''} />
          {runLabel}
        </button>

        <button
          type="button"
          onClick={props.onStop}
          disabled={!running}
          className="btn-compact btn-danger"
          title="Stop"
        >
          <Square size={14} />
        </button>

        <div className="w-px h-5 bg-[color:var(--border)] mx-1" />

        {/* Secondary Actions */}
        <button type="button" onClick={props.onNewFile} className="btn-compact" title="New File">
          <Plus size={14} />
        </button>

        <button type="button" onClick={props.onShare} className="btn-compact" title="Share">
          <Share2 size={14} />
        </button>

        <button type="button" onClick={props.onOpenTools} className="btn-compact" title="Tools">
          <Wrench size={14} />
        </button>

        <button
          type="button"
          onClick={props.onToggleContest}
          className={cn(
            'btn-compact',
            contestConnected && 'text-yellow-400',
            contestConnected && contestStarted && 'animate-pulse'
          )}
          title={contestConnected ? 'Contest Panel' : 'Connect to Contest'}
        >
          <Trophy size={14} />
        </button>

        <button type="button" onClick={props.onOpenSettings} className="btn-compact" title="Settings">
          <SlidersHorizontal size={14} />
        </button>
      </div>

      {/* Right: Theme Toggle */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleTheme}
          className="btn-compact"
          title={isDark ? 'Light Mode' : 'Dark Mode'}
        >
          {isDark ? <Sun size={14} /> : <Moon size={14} />}
        </button>
      </div>
    </div>
  )
}
