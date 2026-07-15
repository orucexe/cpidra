import { cn } from '@/lib/utils'

export default function ToolsInfo() {
  return (
    <div className="space-y-4">
      <div>
        <div className="text-sm font-semibold text-[color:var(--text)]">System Information</div>
        <div className="mt-2 text-xs text-[color:var(--muted)] leading-relaxed">
          The code you write in Cpidra IDE is executed directly on the server.
          The workspace automatically identifies the entry point (main.cpp or main.py), and results are
          shown in the console as well as mirrored to <span className="font-mono text-[color:var(--accent)]">output.txt</span>.
        </div>
      </div>

      <div className={cn('rounded-xl border border-[color:var(--border)] bg-[color:var(--panel)] p-3')}>
        <div className="text-xs font-semibold text-[color:var(--text)]">Keyboard Shortcuts (Monaco/VS Code)</div>
        <div className="mt-3 space-y-2 text-[11px] text-[color:var(--muted)]">
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Find match</span>
            <span className="font-mono text-[color:var(--accent-2)]">Ctrl + F</span>
          </div>
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Replace find</span>
            <span className="font-mono text-[color:var(--accent-2)]">Ctrl + H</span>
          </div>
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Toggle Comment</span>
            <span className="font-mono text-[color:var(--accent-2)]">Ctrl + /</span>
          </div>
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Add selection to next find match</span>
            <span className="font-mono text-[color:var(--accent-2)]">Ctrl + D</span>
          </div>
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Move Line Up/Down</span>
            <span className="font-mono text-[color:var(--accent-2)]">Alt + ↑/↓</span>
          </div>
          <div className="flex justify-between border-b border-[color:var(--border)]/50 pb-1">
            <span>Undo / Redo</span>
            <span className="font-mono text-[color:var(--accent-2)]">Ctrl + Z / Y</span>
          </div>

        </div>
      </div>

      <div className={cn('rounded-xl border border-[color:var(--border)] bg-[color:var(--panel)] p-3')}>
        <div className="text-xs font-semibold text-[color:var(--text)]">Environments</div>
        <div className="mt-2 space-y-1 text-[11px] text-[color:var(--muted)]">
          <div className="flex justify-between">
            <span>C++ (g++)</span>
            <span className="font-mono text-[color:var(--text)]">13.3.0 (C++23)</span>
          </div>
          <div className="flex justify-between">
            <span>Python</span>
            <span className="font-mono text-[color:var(--text)]">3.12.3</span>
          </div>
        </div>
      </div>

    </div>
  )
}

