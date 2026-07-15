import { useState } from 'react'
import ToolsPanel from '@/components/ide/ToolsPanel'

export default function ToolsPage() {
  const [open, setOpen] = useState(true)

  return (
    <div className="h-screen">
      <ToolsPanel
        open={open}
        onClose={() => setOpen(false)}
      />
      {!open ? (
        <div className="h-full flex items-center justify-center text-sm text-[color:var(--muted)]">
          Tools closed.
        </div>
      ) : null}
    </div>
  )
}
