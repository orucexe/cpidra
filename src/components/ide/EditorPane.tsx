import { useEffect, useMemo, useRef, useCallback } from 'react'
import Editor from '@monaco-editor/react'
import type * as monaco from 'monaco-editor'
import { useIdeStore } from '@/stores/ideStore'

type Props = {
  onCursor: (pos: { lineNumber: number; column: number }) => void
  onEditor?: (editor: unknown) => void
}

export default function EditorPane(props: Props) {
  const files = useIdeStore((s) => s.files)
  const activePath = useIdeStore((s) => s.activePath)
  const updateContent = useIdeStore((s) => s.updateContent)
  const settings = useIdeStore((s) => s.settings)
  const isDark = useIdeStore((s) => s.isDark)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof monaco | null>(null)

  const themeName = useMemo(() => {
    if (settings.editorTheme !== 'default') return settings.editorTheme
    return isDark ? 'cpidra-purple' : 'cpidra-light'
  }, [isDark, settings.editorTheme])

  // Update editor theme when isDark or editorTheme changes
  useEffect(() => {
    if (editorRef.current && monacoRef.current) {
      monacoRef.current.editor.setTheme(themeName)
    }
  }, [themeName])

  const handleEditorWillMount = (monacoInstance: typeof monaco) => {
    monacoInstance.editor.defineTheme('cpidra-purple', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: 'A855F7', fontStyle: 'bold' },
        { token: 'string', foreground: '4ADE80' },
        { token: 'number', foreground: 'F472B6' },
        { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
        { token: 'type', foreground: '60A5FA' },
        { token: 'class', foreground: 'C084FC', fontStyle: 'bold' },
        { token: 'function', foreground: '2DD4BF' },
        { token: 'operator', foreground: 'FBBF24' },
      ],
      colors: {
        'editor.background': '#0D0A14',
        'editor.foreground': '#E2E8F0',
        'editor.lineHighlightBackground': '#1A1429',
        'editorCursor.foreground': '#A855F7',
        'editor.selectionBackground': '#3B0764',
        'editorLineNumber.foreground': '#4B5563',
        'editorLineNumber.activeForeground': '#A855F7',
        'editorSuggestWidget.background': '#130E1F',
        'editorSuggestWidget.border': '#3B0764',
      }
    })

    monacoInstance.editor.defineTheme('cpidra-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: '9333EA', fontStyle: 'bold' },
        { token: 'string', foreground: '16A34A' },
        { token: 'number', foreground: 'DB2777' },
        { token: 'comment', foreground: '6B7280', fontStyle: 'italic' },
        { token: 'type', foreground: '2563EB' },
        { token: 'class', foreground: '7E22CE', fontStyle: 'bold' },
        { token: 'function', foreground: '0D9488' },
        { token: 'operator', foreground: 'D97706' },
      ],
      colors: {
        'editor.background': '#FAFAFA',
        'editor.foreground': '#1E293B',
        'editor.lineHighlightBackground': '#F3E8FF',
        'editorCursor.foreground': '#9333EA',
        'editor.selectionBackground': '#E9D5FF',
        'editorLineNumber.foreground': '#9CA3AF',
        'editorLineNumber.activeForeground': '#9333EA',
        'editorSuggestWidget.background': '#FFFFFF',
        'editorSuggestWidget.border': '#E9D5FF',
      }
    })

    monacoInstance.editor.defineTheme('cpidra-ocean', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'keyword', foreground: '0EA5E9', fontStyle: 'bold' },
        { token: 'string', foreground: '34D399' },
        { token: 'number', foreground: 'FCD34D' },
        { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
        { token: 'type', foreground: 'A78BFA' },
        { token: 'function', foreground: '38BDF8' },
      ],
      colors: {
        'editor.background': '#08121A',
        'editor.foreground': '#F1F5F9',
        'editor.lineHighlightBackground': '#0F2133',
        'editorCursor.foreground': '#38BDF8',
        'editor.selectionBackground': '#0C4A6E',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#38BDF8',
      }
    })
  }

  const active = useMemo(() => files.find((f) => f.path === activePath), [files, activePath])
  const language = useMemo(() => {
    const p = activePath.toLowerCase()
    if (p.endsWith('.py')) return 'python'
    if (p.endsWith('.md')) return 'markdown'
    if (p.endsWith('.json')) return 'json'
    if (p.endsWith('.yml') || p.endsWith('.yaml')) return 'yaml'
    if (p.endsWith('.css')) return 'css'
    if (p.endsWith('.html')) return 'html'
    if (p.endsWith('.ts')) return 'typescript'
    if (p.endsWith('.tsx')) return 'typescript'
    if (p.endsWith('.js')) return 'javascript'
    if (p.endsWith('.h') || p.endsWith('.hpp')) return 'cpp'
    if (p.endsWith('.cpp') || p.endsWith('.cc') || p.endsWith('.cxx')) return 'cpp'
    return 'plaintext'
  }, [activePath])

  return (
    <div className="h-full">
      <Editor
        height="100%"
        language={language}
        theme={themeName}
        value={active?.content ?? ''}
        onChange={(v) => updateContent(activePath, v ?? '')}
        beforeMount={handleEditorWillMount}
        onMount={(editor, monaco) => {
          editorRef.current = editor
          monacoRef.current = monaco
          props.onEditor?.(editor)
          editor.focus()
          props.onCursor(editor.getPosition() ?? { lineNumber: 1, column: 1 })
          editor.onDidChangeCursorPosition((e) => props.onCursor(e.position))
        }}
        options={{
          fontFamily: '"JetBrains Mono", monospace',
          fontSize: settings.fontSize,
          tabSize: settings.tabSize,
          cursorSmoothCaretAnimation: 'on',
          scrollBeyondLastLine: false,
          wordWrap: settings.wordWrap ? 'on' : 'off',
          minimap: { enabled: settings.minimap },
          formatOnType: settings.formatOnType,
          smoothScrolling: settings.smoothScrolling,
          cursorBlinking: settings.cursorBlinking,
          // Common shortcuts like Ctrl+F (Find), Ctrl+H (Replace) are native to Monaco and always active
          renderWhitespace: 'selection',
          quickSuggestions: true,
          acceptSuggestionOnEnter: 'off',
          bracketPairColorization: { enabled: true },
          padding: { top: 14, bottom: 14 },
        }}
      />
    </div>
  )
}
