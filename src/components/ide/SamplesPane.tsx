import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, Loader2, Play, GitCompare, AlertCircle, Info, Plus, Trash2, X, Pencil, Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { fetchSamples, diffLines, type Sample, type DiffLine } from '@/utils/samples'
import { compileRun } from '@/utils/compileRun'
import { useIdeStore } from '@/stores/ideStore'
import { useContestStore } from '@/stores/contestStore'

type SampleResult = {
  actualOutput: string
  exitCode: number | null
  error: string
  durationMs: number
}

function normalizeOutput(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(/\s+$/, '')
}

function sampleStatus(sample: Sample | undefined, result: SampleResult | undefined): 'idle' | 'pass' | 'fail' | 'error' {
  if (!result) return 'idle'
  if (result.error) return 'error'
  if (!sample) return 'idle'
  return normalizeOutput(sample.output) === normalizeOutput(result.actualOutput) ? 'pass' : 'fail'
}

export default function SamplesPane() {
  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const compiler = useIdeStore((s) => s.compiler)
  // Same cookies as Contest mode / Settings — used for Codeforces sample fetch
  const contestCookies = useContestStore((s) => s.cookies)

  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [samples, setSamples] = useState<Sample[]>([])
  const [host, setHost] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState(0)
  const [runningIndex, setRunningIndex] = useState<number | null>(null)
  const [runningAll, setRunningAll] = useState(false)
  const [results, setResults] = useState<Record<number, SampleResult>>({})
  const [showDiff, setShowDiff] = useState(false)
  const [showInfo, setShowInfo] = useState(false)

  // Manual editing state
  const [editing, setEditing] = useState(false)
  const [draftInput, setDraftInput] = useState('')
  const [draftOutput, setDraftOutput] = useState('')

  const abortRef = useRef<AbortController | null>(null)
  const runnable = (p: string) => /\.(py|cpp|cc|cxx)$/i.test(p)

  const onLoadSamples = useCallback(async () => {
    if (!url.trim()) {
      setErrorMsg('Enter a problem URL or add a sample manually with +')
      return
    }
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac

    setLoading(true)
    setErrorMsg(null)
    setResults({})

    const res = await fetchSamples(url.trim(), {
      signal: ac.signal,
      cookies: contestCookies,
    })
    setLoading(false)
    if (res.ok === false) {
      setErrorMsg(`Could not load samples: ${res.error}. You can add samples manually using the + button.`)
      return
    }
    setSamples(res.samples)
    setHost(res.host)
    setActiveSample(0)
  }, [url, contestCookies])

  const onAddManual = useCallback(() => {
    setDraftInput('')
    setDraftOutput('')
    setEditing(true)
    setErrorMsg(null)
  }, [])

  const onEditCurrent = useCallback(() => {
    const s = samples[activeSample]
    if (!s) return
    setDraftInput(s.input)
    setDraftOutput(s.output)
    setEditing(true)
  }, [activeSample, samples])

  const onSaveManual = useCallback(() => {
    const input = draftInput
    const output = draftOutput
    if (!input.trim() && !output.trim()) {
      setErrorMsg('Input or expected output cannot both be empty')
      return
    }

    // If currently editing an existing sample (samples[activeSample] exists and we pressed edit),
    // replace it. Otherwise append a new one.
    setSamples((prev) => {
      // If editing was opened via "Edit current" we replace at activeSample; otherwise append.
      // We detect this by comparing against the current active sample's content - simpler: always append if no match.
      // Use a more explicit flag via closure:
      return prev
    })

    // Use a sentinel to distinguish add vs edit: we stored draft initialized from existing sample only via onEditCurrent
    // So we handle both by checking if the current sample text matches prev draft initial via reference.
    // Simpler: always append unless draft matches the currently active sample's values.
    setSamples((prev) => {
      const curr = prev[activeSample]
      if (curr && (curr.input !== input || curr.output !== output)) {
        // If original content matches a previous edit (heuristic), check if we want to replace
        // We'll do this cleanly by a separate editingIndex state - refactor below
      }
      return prev
    })

    // Cleaner flow: if editingIndex is set, replace; else append.
    setSamples((prev) => {
      if (editingIndex !== null) {
        const next = [...prev]
        next[editingIndex] = { input, output }
        return next
      }
      return [...prev, { input, output }]
    })

    setResults((prev) => {
      // Invalidate result for the affected index
      const next = { ...prev }
      const idx = editingIndex !== null ? editingIndex : samples.length
      delete next[idx]
      return next
    })
    setActiveSample(editingIndex !== null ? editingIndex : samples.length)
    setEditingIndex(null)
    setEditing(false)
  }, [draftInput, draftOutput, samples.length, activeSample])

  // Proper editingIndex state
  const [editingIndex, setEditingIndex] = useState<number | null>(null)

  const onEditCurrentProper = useCallback(() => {
    const s = samples[activeSample]
    if (!s) return
    setDraftInput(s.input)
    setDraftOutput(s.output)
    setEditingIndex(activeSample)
    setEditing(true)
  }, [activeSample, samples])

  const onAddManualProper = useCallback(() => {
    setDraftInput('')
    setDraftOutput('')
    setEditingIndex(null)
    setEditing(true)
    setErrorMsg(null)
  }, [])

  const onCancelEdit = useCallback(() => {
    setEditing(false)
    setEditingIndex(null)
    setDraftInput('')
    setDraftOutput('')
  }, [])

  const onDeleteCurrent = useCallback(() => {
    if (samples.length === 0) return
    setSamples((prev) => prev.filter((_, i) => i !== activeSample))
    setResults((prev) => {
      const next: Record<number, SampleResult> = {}
      // Re-index results after removal
      Object.entries(prev).forEach(([k, v]) => {
        const idx = Number(k)
        if (idx < activeSample) next[idx] = v
        else if (idx > activeSample) next[idx - 1] = v
      })
      return next
    })
    setActiveSample((prev) => Math.max(0, Math.min(prev, samples.length - 2)))
  }, [activeSample, samples.length])

  const runOne = useCallback(async (index: number): Promise<void> => {
    const sample = samples[index]
    if (!sample) return
    if (!runnable(activePath)) {
      setErrorMsg('Open a .cpp or .py file to run samples')
      return
    }
    setErrorMsg(null)
    setRunningIndex(index)

    const language = activePath.toLowerCase().endsWith('.py') ? 'python' : 'cpp'
    const res = await compileRun({
      files,
      entry: activePath,
      stdin: sample.input,
      compiler,
      language,
    })

    setRunningIndex(null)

    if (!res.ok) {
      setResults((prev) => ({
        ...prev,
        [index]: { actualOutput: '', exitCode: null, error: 'Request failed', durationMs: 0 },
      }))
      return
    }
    if (!res.compile.success) {
      setResults((prev) => ({
        ...prev,
        [index]: { actualOutput: '', exitCode: null, error: res.compile.stderr || 'Compile failed', durationMs: 0 },
      }))
      return
    }
    setResults((prev) => ({
      ...prev,
      [index]: {
        actualOutput: (res.run?.stdout ?? '').replace(/\r\n/g, '\n'),
        exitCode: res.run?.exitCode ?? null,
        error: res.run?.stderr ?? '',
        durationMs: res.run?.durationMs ?? 0,
      },
    }))
  }, [activePath, compiler, files, samples])

  const onRunAll = useCallback(async () => {
    if (!runnable(activePath)) {
      setErrorMsg('Open a .cpp or .py file to run samples')
      return
    }
    setRunningAll(true)
    for (let i = 0; i < samples.length; i++) {
      await runOne(i)
    }
    setRunningAll(false)
  }, [activePath, runOne, samples.length])

  const currentSample = samples[activeSample]
  const currentResult = results[activeSample]

  const diff = useMemo(() => {
    if (!currentSample || !currentResult) return null
    return diffLines(normalizeOutput(currentSample.output), normalizeOutput(currentResult.actualOutput))
  }, [currentSample, currentResult])

  const verdict = sampleStatus(currentSample, currentResult)

  return (
    <div className="h-full flex flex-col">
      {/* URL bar */}
      <div className="flex items-center gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <Link size={14} className="text-[color:var(--muted)] flex-shrink-0" />
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onLoadSamples() }}
          placeholder="Paste problem URL (e.g. https://atcoder.jp/contests/abc444/tasks/abc444_a)"
          className={cn(
            'flex-1 min-w-0 rounded-md border px-2 py-1 text-xs outline-none',
            'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
            'focus:border-[color:var(--accent-2)] focus:shadow-[0_0_0_2px_rgba(74,222,128,0.18)]',
          )}
          spellCheck={false}
        />
        <button
          type="button"
          onClick={onLoadSamples}
          disabled={loading}
          className="btn-compact btn-accent !px-2 !py-1"
          title="Load samples from URL"
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : 'Load'}
        </button>
        <button
          type="button"
          onClick={onAddManualProper}
          className="btn-compact !px-2 !py-1"
          title="Add a sample manually"
        >
          <Plus size={12} />
        </button>
        <button
          type="button"
          onClick={() => setShowInfo((v) => !v)}
          className={cn('btn-compact !px-2 !py-1', showInfo && 'btn-accent')}
          title="Info about sample sources"
        >
          <Info size={12} />
        </button>
      </div>

      {/* Info panel */}
      {showInfo && (
        <div className="px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-2)] text-xs text-[color:var(--muted)] leading-relaxed">
          <div className="font-semibold text-[color:var(--text)] mb-1">How sample fetching works</div>
          <ul className="list-disc pl-4 space-y-1">
            <li>Paste a problem URL from a supported judge and press <b>Load</b>.</li>
            <li>
              Some sites block automated fetching (Cloudflare, client-side rendering, or login walls).
              When that happens you will see an error like <i>HTTP 403</i> or <i>No samples found on this page</i>.
            </li>
            <li>
              In those cases click the <b>+</b> button and add samples manually by pasting the input
              and the expected output from the problem page.
            </li>
            <li>Click a sample tab to select it. The <b>pencil</b> lets you edit it, the <b>trash</b> removes it.</li>
            <li>Runtime shown on each tab is for that single sample only.</li>
            <li>Click the <b>diff</b> button to highlight lines where your output and the expected output disagree.</li>
          </ul>
        </div>
      )}

      {/* Error */}
      {errorMsg && (
        <div className="flex items-start gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--danger)]/10 text-[color:var(--danger)] text-xs">
          <AlertCircle size={14} className="flex-shrink-0 mt-0.5" />
          <span className="flex-1 break-words">{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="flex-shrink-0 text-[color:var(--danger)] hover:opacity-75"
            title="Dismiss"
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Manual editor */}
      {editing && (
        <div className="flex-1 min-h-0 flex flex-col p-3 gap-2 overflow-auto">
          <div className="text-xs font-semibold text-[color:var(--text)]">
            {editingIndex !== null ? `Edit sample ${editingIndex + 1}` : 'Add a sample manually'}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 flex-1 min-h-[200px]">
            <div className="flex flex-col">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-1">Input</div>
              <textarea
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                className={cn(
                  'flex-1 resize-none rounded-md border px-2 py-1.5 text-xs outline-none',
                  'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
                  'focus:border-[color:var(--accent-2)]',
                )}
                style={{ fontFamily: 'var(--mono-font)' }}
                placeholder="Paste sample input here..."
                spellCheck={false}
              />
            </div>
            <div className="flex flex-col">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted)] mb-1">Expected Output</div>
              <textarea
                value={draftOutput}
                onChange={(e) => setDraftOutput(e.target.value)}
                className={cn(
                  'flex-1 resize-none rounded-md border px-2 py-1.5 text-xs outline-none',
                  'border-[color:var(--border)] bg-[color:var(--panel-2)] text-[color:var(--text)]',
                  'focus:border-[color:var(--accent-2)]',
                )}
                style={{ fontFamily: 'var(--mono-font)' }}
                placeholder="Paste expected output here..."
                spellCheck={false}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancelEdit}
              className="btn-compact !px-2 !py-1"
            >
              <X size={12} /> Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (!draftInput && !draftOutput) {
                  setErrorMsg('Provide at least one of input or expected output')
                  return
                }
                setSamples((prev) => {
                  if (editingIndex !== null) {
                    const next = [...prev]
                    next[editingIndex] = { input: draftInput, output: draftOutput }
                    return next
                  }
                  return [...prev, { input: draftInput, output: draftOutput }]
                })
                setResults((prev) => {
                  const next = { ...prev }
                  const idx = editingIndex !== null ? editingIndex : samples.length
                  delete next[idx]
                  return next
                })
                setActiveSample(editingIndex !== null ? editingIndex : samples.length)
                setEditingIndex(null)
                setEditing(false)
              }}
              className="btn-compact btn-accent !px-2 !py-1"
            >
              <Check size={12} /> Save
            </button>
          </div>
        </div>
      )}

      {!editing && samples.length > 0 && (
        <>
          {/* Sample tabs + actions */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[color:var(--border)] bg-[color:var(--panel-3)] overflow-x-auto">
            <div className="flex items-center gap-1.5 min-w-0">
              {host && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted)] mr-2 flex-shrink-0">
                  {host}
                </span>
              )}
              {samples.map((s, i) => {
                const result = results[i]
                const status = sampleStatus(s, result)
                const isRunning = runningIndex === i
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setActiveSample(i)}
                    className={cn(
                      'rounded-md border px-2.5 py-1 text-[11px] font-semibold transition flex items-center gap-1.5 flex-shrink-0',
                      'border-[color:var(--border)]',
                      i === activeSample
                        ? 'bg-[color:var(--panel)] text-[color:var(--text)]'
                        : 'bg-[color:var(--panel-2)] text-[color:var(--muted)] hover:text-[color:var(--text)]',
                      status === 'pass' && i === activeSample && 'border-[color:var(--accent-2)]/50',
                      (status === 'fail' || status === 'error') && i === activeSample && 'border-[color:var(--danger)]/50',
                    )}
                  >
                    <span>{i + 1}</span>
                    {isRunning && <Loader2 size={10} className="animate-spin" />}
                    {!isRunning && status === 'pass' && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--accent-2)] shadow-[0_0_6px_rgba(74,222,128,0.6)]" />
                    )}
                    {!isRunning && (status === 'fail' || status === 'error') && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[color:var(--danger)] shadow-[0_0_6px_rgba(244,114,182,0.6)]" />
                    )}
                    {result && !isRunning && (
                      <span className="text-[10px] text-[color:var(--faint)] font-mono">{result.durationMs}ms</span>
                    )}
                  </button>
                )
              })}
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                type="button"
                onClick={onEditCurrentProper}
                disabled={!currentSample}
                className="btn-compact !px-2 !py-1"
                title="Edit this sample"
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                onClick={onDeleteCurrent}
                disabled={!currentSample}
                className="btn-compact !px-2 !py-1"
                title="Remove this sample"
              >
                <Trash2 size={12} />
              </button>
              <div className="w-px h-4 bg-[color:var(--border)] mx-0.5" />
              <button
                type="button"
                onClick={() => setShowDiff((v) => !v)}
                disabled={!currentResult}
                className={cn(
                  'btn-compact !px-2 !py-1',
                  showDiff && currentResult && 'btn-accent',
                )}
                title="Toggle diff"
              >
                <GitCompare size={12} />
              </button>
              <button
                type="button"
                onClick={() => runOne(activeSample)}
                disabled={runningIndex !== null || runningAll || !runnable(activePath)}
                className="btn-compact btn-accent !px-2 !py-1"
                title="Run this sample"
              >
                {runningIndex === activeSample ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />}
                Run
              </button>
              <button
                type="button"
                onClick={onRunAll}
                disabled={runningIndex !== null || runningAll || !runnable(activePath)}
                className="btn-compact !px-2 !py-1"
                title="Run all samples"
              >
                {runningAll ? <Loader2 size={12} className="animate-spin" /> : 'All'}
              </button>
            </div>
          </div>

          {/* Sample content: Input | Your Output | Expected */}
          {currentSample && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-3 gap-0 overflow-hidden">
              <PaneBlock
                label="Input"
                tone="neutral"
                content={currentSample.input}
              />
              <PaneBlock
                label="Your Output"
                tone={verdict === 'pass' ? 'pass' : (verdict === 'fail' || verdict === 'error') ? 'fail' : 'neutral'}
                content={currentResult?.error || currentResult?.actualOutput || '—'}
                diffLines={showDiff && diff ? diff.actual : null}
                diffColor="red"
              />
              <PaneBlock
                label="Expected"
                tone="neutral"
                content={currentSample.output}
                diffLines={showDiff && diff ? diff.expected : null}
                diffColor="green"
                isLast
              />
            </div>
          )}
        </>
      )}

      {!editing && samples.length === 0 && !errorMsg && !loading && (
        <div className="flex-1 flex items-center justify-center text-xs text-[color:var(--muted)] p-6 text-center">
          <div>
            <div>Paste a problem URL and press Load, or press + to add a sample manually.</div>
            <div className="mt-2 opacity-75">Click the <span className="inline-flex items-center"><Info size={11} /></span> button for more info.</div>
          </div>
        </div>
      )}
    </div>
  )
}

function PaneBlock(props: {
  label: string
  tone: 'neutral' | 'pass' | 'fail'
  content: string
  diffLines?: DiffLine[] | null
  diffColor?: 'red' | 'green'
  isLast?: boolean
}) {
  return (
    <div className={cn(
      'flex flex-col min-h-0 min-w-0',
      !props.isLast && 'md:border-r border-[color:var(--border)]',
    )}>
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[color:var(--border)] bg-[color:var(--panel-3)]">
        <div className={cn(
          'text-[10px] font-sememibold tracking-wide uppercase flex items-center gap-1.5',
          'font-semibold',
          props.tone === 'pass' && 'text-[color:var(--accent-2)]',
          props.tone === 'fail' && 'text-[color:var(--danger)]',
          props.tone === 'neutral' && 'text-[color:var(--muted)]',
        )}>
          <span className={cn(
            'w-1.5 h-1.5 rounded-full',
            props.tone === 'pass' && 'bg-[color:var(--accent-2)] shadow-[0_0_6px_rgba(74,222,128,0.6)]',
            props.tone === 'fail' && 'bg-[color:var(--danger)] shadow-[0_0_6px_rgba(244,114,182,0.6)]',
            props.tone === 'neutral' && 'bg-[color:var(--faint)]',
          )} />
          {props.label}
        </div>
      </div>
      <div className="flex-1 overflow-auto px-3 py-2 font-mono text-xs" style={{ fontFamily: 'var(--mono-font)' }}>
        {props.diffLines ? (
          <pre className="whitespace-pre-wrap break-words leading-relaxed text-[color:var(--text)]">
            {props.diffLines.map((ln, i) => {
              if (ln.type === 'pad') {
                return <span key={i} className="block opacity-0 select-none">·</span>
              }
              if (ln.type === 'same') {
                return <span key={i} className="block">{ln.text || '\u00A0'}</span>
              }
              const text = ln.text || '\u00A0'
              return (
                <span
                  key={i}
                  className={cn(
                    'block',
                    props.diffColor === 'red' && 'diff-highlight-red',
                    props.diffColor === 'green' && 'diff-highlight-green',
                  )}
                >
                  {text}
                </span>
              )
            })}
          </pre>
        ) : (
          <pre className="whitespace-pre-wrap break-words leading-relaxed text-[color:var(--text)]">
            {props.content || '—'}
          </pre>
        )}
      </div>
    </div>
  )
}
