import { useState, useCallback } from 'react'
import { X, Trophy, CheckCircle, AlertCircle } from 'lucide-react'
import { useIdeStore } from '@/stores/ideStore'
import { useContestStore } from '@/stores/contestStore'
import { verifyContestCookies } from '@/utils/contest'
import { cn } from '@/lib/utils'
import { strings } from '@/i18n/strings'

type Props = {
  open: boolean
  onClose: () => void
}

export default function SettingsDialog(props: Props) {
  const settings = useIdeStore((s) => s.settings)
  const setSettings = useIdeStore((s) => s.setSettings)
  const contestCookies = useContestStore((s) => s.cookies)
  const setContestCookies = useContestStore((s) => s.setCookies)

  const [verifyStatus, setVerifyStatus] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle')
  const [verifyHandle, setVerifyHandle] = useState<string | null>(null)
  const [verifyError, setVerifyError] = useState<string | null>(null)

  const handleVerifyCookies = useCallback(async () => {
    if (!contestCookies.trim()) {
      setVerifyStatus('error')
      setVerifyError('Please enter your cookies first')
      return
    }

    setVerifyStatus('verifying')
    setVerifyError(null)
    setVerifyHandle(null)

    try {
      const result = await verifyContestCookies('https://codeforces.com/contest/1', contestCookies)
      if (result.ok) {
        setVerifyStatus('success')
        setVerifyHandle(result.handle ?? null)
      } else {
        setVerifyStatus('error')
        const err = result as { ok: false; error: string }
        setVerifyError(err.error)
      }
    } catch (err) {
      setVerifyStatus('error')
      setVerifyError((err as Error).message)
    }
  }, [contestCookies])

  if (!props.open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        className="absolute inset-0 bg-black/50"
        aria-label={strings.dialogs.close}
        onClick={props.onClose}
      />

      <div className="relative w-full max-w-lg rounded-xl border border-[color:var(--border)] bg-[color:var(--panel)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[color:var(--border)] px-4 py-3">
          <div className="text-sm font-semibold text-[color:var(--text)]">{strings.settings.title}</div>
          <button
            type="button"
            onClick={props.onClose}
            className="rounded-md border border-[color:var(--border)] bg-[color:var(--panel-2)] p-2 text-[color:var(--muted)] transition hover:bg-[color:var(--panel-3)] hover:text-[color:var(--text)]"
            aria-label={strings.dialogs.close}
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-[color:var(--muted)]">
              {strings.settings.fontSize}
              <input
                type="number"
                defaultValue={settings.fontSize}
                min={12}
                max={24}
                onBlur={(e) => {
                  const v = parseInt(e.target.value, 10)
                  if (!isNaN(v) && v >= 12 && v <= 24) setSettings({ fontSize: v })
                  else e.target.value = String(settings.fontSize)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                className={cn(
                  'mt-2 w-full rounded-md border px-3 py-2 text-sm outline-none transition',
                  'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
                )}
              />
            </label>
            <label className="text-xs font-semibold text-[color:var(--muted)]">
              {strings.settings.tabSize}
              <input
                type="number"
                defaultValue={settings.tabSize}
                min={2}
                max={8}
                onBlur={(e) => {
                  const v = parseInt(e.target.value, 10)
                  if (!isNaN(v) && v >= 2 && v <= 8) setSettings({ tabSize: v })
                  else e.target.value = String(settings.tabSize)
                }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                className={cn(
                  'mt-2 w-full rounded-md border px-3 py-2 text-sm outline-none transition',
                  'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
                )}
              />
            </label>

            <label className="flex items-start gap-4">
              <input
                type="checkbox"
                className="mt-1 flex-shrink-0 accent-[color:var(--accent)]"
                checked={settings.minimap}
                onChange={(e) => setSettings({ minimap: e.target.checked })}
              />
              <div className="flex-1">
                <div className="text-sm font-semibold text-[color:var(--text)]">Minimap</div>
                <div className="text-xs text-[color:var(--muted)]">Show the code minimap on the right side of the editor.</div>
              </div>
            </label>

            <label className="flex items-start gap-4">
              <input
                type="checkbox"
                className="mt-1 flex-shrink-0 accent-[color:var(--accent)]"
                checked={settings.formatOnType}
                onChange={(e) => setSettings({ formatOnType: e.target.checked })}
              />
              <div className="flex-1">
                <div className="text-sm font-semibold text-[color:var(--text)]">Format on Type</div>
                <div className="text-xs text-[color:var(--muted)]">Automatically format code as you type.</div>
              </div>
            </label>

            <label className="flex items-start gap-4">
              <input
                type="checkbox"
                className="mt-1 flex-shrink-0 accent-[color:var(--accent)]"
                checked={settings.smoothScrolling}
                onChange={(e) => setSettings({ smoothScrolling: e.target.checked })}
              />
              <div className="flex-1">
                <div className="text-sm font-semibold text-[color:var(--text)]">Smooth Scrolling</div>
                <div className="text-xs text-[color:var(--muted)]">Enable smooth animation when scrolling the editor.</div>
              </div>
            </label>

            <div className="flex flex-col gap-2">
              <div className="text-sm font-semibold text-[color:var(--text)]">Cursor Blinking</div>
              <select
                className="w-full rounded-md border px-2 py-1.5 text-xs outline-none transition-all duration-200 border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)] focus:border-[color:var(--accent)] focus:shadow-[0_0_0_2px_rgba(168,85,247,0.2)]"
                value={settings.cursorBlinking}
                onChange={(e) => setSettings({ cursorBlinking: e.target.value as any })}
              >
                <option value="blink">Blink</option>
                <option value="smooth">Smooth</option>
                <option value="phase">Phase</option>
                <option value="expand">Expand</option>
                <option value="solid">Solid</option>
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <div className="text-sm font-semibold text-[color:var(--text)]">Editor Theme</div>
              <select
                className="w-full rounded-md border px-2 py-1.5 text-xs outline-none transition-all duration-200 border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)] focus:border-[color:var(--accent)] focus:shadow-[0_0_0_2px_rgba(168,85,247,0.2)]"
                value={settings.editorTheme}
                onChange={(e) => setSettings({ editorTheme: e.target.value as any })}
              >
                <option value="default">Default UI Match</option>
                <option value="cpidra-purple">Cpidra Purple (Dark)</option>
                <option value="cpidra-light">Cpidra Light (Light)</option>
                <option value="cpidra-ocean">Cpidra Ocean (Dark)</option>
                <option value="hc-black">High Contrast (Dark)</option>
                <option value="hc-light">High Contrast (Light)</option>
                <option value="vs">Visual Studio (Light)</option>
                <option value="vs-dark">Visual Studio (Dark)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-3 rounded-lg border border-[color:var(--border)] bg-[color:var(--panel-2)] px-3 py-3">
            <div>
              <div className="text-sm font-semibold text-[color:var(--text)]">{strings.settings.wordWrap}</div>
              <div className="text-xs text-[color:var(--muted)]">{strings.settings.wordWrapDesc}</div>
            </div>
            <input
              type="checkbox"
              checked={settings.wordWrap}
              onChange={(e) => setSettings({ wordWrap: e.target.checked })}
              className="h-4 w-4 accent-[color:var(--accent)]"
            />
          </label>

          {/* Contest Cookies Section */}
          <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--panel-2)] p-3">
            <div className="flex items-center gap-2 mb-3">
              <Trophy size={14} className="text-yellow-400" />
              <div className="text-sm font-semibold text-[color:var(--text)]">Contest Cookies</div>
            </div>
            <div className="text-xs text-[color:var(--muted)] mb-3">
              Paste your Codeforces <strong>JSESSIONID</strong> to enable contest submission.
              Open Codeforces in your browser, press <kbd>F12</kbd> → Application → Cookies,
              find <code>JSESSIONID</code>, copy the whole <code>JSESSIONID=&lt;value&gt;</code>
              and paste it below. No other cookies needed.
            </div>
            <textarea
              value={contestCookies}
              onChange={(e) => setContestCookies(e.target.value)}
              placeholder="JSESSIONID=6A3F5B8C9D..."
              className={cn(
                'w-full h-20 resize-none rounded-md border px-3 py-2 text-xs outline-none transition-all duration-200',
                'border-[color:var(--border)] bg-[color:var(--panel-3)] text-[color:var(--text)]',
                'focus:border-[color:var(--accent-2)] focus:shadow-[0_0_0_2px_rgba(74,222,128,0.2)]',
                'font-mono',
              )}
              spellCheck={false}
            />
            <div className="flex items-center gap-2 mt-2">
              <button
                type="button"
                onClick={handleVerifyCookies}
                disabled={verifyStatus === 'verifying' || !contestCookies.trim()}
                className={cn(
                  'px-3 py-1.5 rounded-md text-xs font-semibold transition-all duration-200',
                  'bg-[color:var(--accent-2)] text-black hover:opacity-90',
                  'disabled:opacity-50 disabled:cursor-not-allowed',
                )}
              >
                {verifyStatus === 'verifying' ? 'Verifying...' : 'Verify'}
              </button>
              {verifyStatus === 'success' && (
                <div className="flex items-center gap-1 text-xs text-green-400">
                  <CheckCircle size={12} />
                  {verifyHandle ? `Logged in as ${verifyHandle}` : 'Cookies valid'}
                </div>
              )}
              {verifyStatus === 'error' && verifyError && (
                <div className="flex items-center gap-1 text-xs text-[color:var(--danger)]">
                  <AlertCircle size={12} />
                  {verifyError}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
