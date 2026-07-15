import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type IdeFile = {
  path: string
  content: string
}

export type IdeSettings = {
  fontSize: number
  tabSize: number
  wordWrap: boolean
  minimap: boolean
  formatOnType: boolean
  smoothScrolling: boolean
  cursorBlinking: 'blink' | 'smooth' | 'phase' | 'expand' | 'solid'
  editorTheme: 'default' | 'hc-black' | 'hc-light' | 'vs' | 'vs-dark' | 'cpidra-purple' | 'cpidra-light' | 'cpidra-ocean'
}

export type CompilerOptions = {
  standard: 'c++17' | 'c++20' | 'c++23'
  optimization: 'O0' | 'O1' | 'O2' | 'O3' | 'Os'
  warnings: boolean
  extraFlags: string
}

export type CompileInfo = {
  success: boolean
  stdout: string
  stderr: string
}

export type RunInfo = {
  exitCode: number | null
  stdout: string
  stderr: string
  timedOut: boolean
  durationMs: number
}

type RunState = {
  status: 'idle' | 'running'
  compile: CompileInfo
  run?: RunInfo
  lastError?: string
}

type IdeState = {
  files: IdeFile[]
  activePath: string
  openTabs: string[]
  stdin: string
  stdinFile: string
  isDark: boolean
  toggleTheme: () => void

  settings: IdeSettings
  compiler: CompilerOptions
  terminalTab: 'console' | 'output' | 'compile' | 'text' | 'samples'
  runState: RunState
  setActive: (path: string) => void
  openTab: (path: string) => void
  closeTab: (path: string) => void
  updateContent: (path: string, content: string) => void
  addFile: (path: string) => void
  renameFile: (from: string, to: string) => void
  deleteFile: (path: string) => void
  setStdin: (stdin: string) => void
  setStdinFile: (path: string) => void
  ensureFile: (path: string) => void
  setSettings: (next: Partial<IdeSettings>) => void
  setCompiler: (next: Partial<CompilerOptions>) => void
  setTerminalTab: (tab: 'console' | 'output' | 'compile' | 'text' | 'samples') => void
  setRunStatus: (status: RunState['status']) => void
  setRunResult: (payload: { compile: CompileInfo; run?: RunInfo }) => void
  setRunError: (message?: string) => void
  importProject: (project: { files: IdeFile[]; entry?: string }) => void
  loadSnapshot: (snapshot: {
    files: IdeFile[]
    entry?: string
    stdin?: string
    settings?: Partial<IdeSettings>
    compiler?: Partial<CompilerOptions>
    terminalTab?: 'console' | 'output' | 'compile' | 'text' | 'samples'
  }) => void
}

// Template content for new files
const getTemplateContent = (path: string): string => {
  const ext = path.split('.').pop()?.toLowerCase()

  if (ext === 'cpp' || ext === 'cc' || ext === 'cxx') {
    return `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, World!" << endl;
    return 0;
}
`
  }

  if (ext === 'py') {
    return `print("Hello, World!")
`
  }

  return ''
}

const ALLOWED_EXTENSIONS = new Set([
  'cpp',
  'cc',
  'cxx',
  'h',
  'hpp',
  'py',
  'txt',
  'md',
  'js',
  'jsx',
  'ts',
  'tsx',
  'html',
  'css',
  'xml',
  'toml',
  'env',
  'sql',
  'json',
  'yml',
  'yaml',
  'csv',
  'tsv',
  'in',
  'out',
  'log',
  'cfg',
  'ini',
])

function isSafePath(p: string): boolean {
  if (!p) return false
  if (p.includes('\0')) return false
  const normalized = p.replace(/\\/g, '/')
  const parts = normalized.split('/').filter(Boolean)
  if (parts.length === 0) return false
  if (parts.some((seg) => seg === '..')) return false
  if (normalized.length > 220) return false
  const name = parts[parts.length - 1] ?? ''
  const idx = name.lastIndexOf('.')
  if (idx <= 0 || idx === name.length - 1) return false
  const ext = name.slice(idx + 1).toLowerCase()
  return ALLOWED_EXTENSIONS.has(ext)
}

const defaultFiles: IdeFile[] = [
  {
    path: 'main.cpp',
    content: `#include <bits/stdc++.h>

using namespace std;

int main() {
  ios::sync_with_stdio(false);
  cin.tie(nullptr);

  cout << "Hello C++" << "\\n";
  return 0;
}
`,
  },
  {
    path: 'output.txt',
    content: '',
  },
]

const defaultSettings: IdeSettings = {
  fontSize: 14,
  tabSize: 2,
  wordWrap: true,
  minimap: false,
  formatOnType: true,
  smoothScrolling: true,
  cursorBlinking: 'smooth',
  editorTheme: 'default',
}

const defaultCompiler: CompilerOptions = {
  standard: 'c++23',
  optimization: 'O2',
  warnings: true,
  extraFlags: '',
}

const emptyCompile: CompileInfo = {
  success: false,
  stdout: '',
  stderr: '',
}

export const useIdeStore = create<IdeState>()(
  persist(
    (set, get) => ({
      files: defaultFiles,
      activePath: 'main.cpp',

      isDark: localStorage.getItem('theme') !== 'light',
      toggleTheme: () => {
        set((s) => {
          const nextDark = !s.isDark
          document.documentElement.classList.remove('light', 'dark')
          document.documentElement.classList.add(nextDark ? 'dark' : 'light')
          localStorage.setItem('theme', nextDark ? 'dark' : 'light')
          return {
            isDark: nextDark,
            // Automatically reset the editor theme to perfectly match the UI default natively
            settings: { ...s.settings, editorTheme: 'default' }
          }
        })
      },

      openTabs: ['main.cpp'],
      stdin: '',
      stdinFile: '',
      settings: defaultSettings,
      compiler: defaultCompiler,
      terminalTab: 'console',
      runState: {
        status: 'idle',
        compile: emptyCompile,
      },
      setActive: (path) => {
        const exists = get().files.some((f) => f.path === path)
        if (!exists) return
        set({ activePath: path })
        get().openTab(path)
      },
      openTab: (path) => {
        set((s) => {
          if (s.openTabs.includes(path)) return s
          return { openTabs: [...s.openTabs, path] }
        })
      },
      closeTab: (path) => {
        set((s) => {
          const nextTabs = s.openTabs.filter((t) => t !== path)
          const nextActive =
            s.activePath === path ? nextTabs[nextTabs.length - 1] ?? s.activePath : s.activePath
          return {
            openTabs: nextTabs,
            activePath: nextActive,
          }
        })
      },
      updateContent: (path, content) => {
        set((s) => ({
          files: s.files.map((f) => (f.path === path ? { ...f, content } : f)),
        }))
      },
      addFile: (path) => {
        const p = path.trim().replace(/\\/g, '/')
        if (!p) return
        if (!isSafePath(p)) {
          get().setRunError('Invalid file name or extension.')
          return
        }
        const exists = get().files.some((f) => f.path === p)
        if (exists) return

        // Generate template content based on file extension
        const content = getTemplateContent(p)

        set((s) => ({
          files: [...s.files, { path: p, content }],
          activePath: p,
          openTabs: s.openTabs.includes(p) ? s.openTabs : [...s.openTabs, p],
        }))
      },
      renameFile: (from, to) => {
        const next = to.trim().replace(/\\/g, '/')
        if (!next) return
        if (!isSafePath(next)) {
          get().setRunError('Invalid file name or extension.')
          return
        }
        if (get().files.some((f) => f.path === next)) return
        set((s) => {
          const files = s.files.map((f) => (f.path === from ? { ...f, path: next } : f))
          const openTabs = s.openTabs.map((t) => (t === from ? next : t))
          const activePath = s.activePath === from ? next : s.activePath
          return { files, openTabs, activePath }
        })
      },
      deleteFile: (path) => {
        if (path === 'output.txt') return
        if (get().files.length <= 1) return
        set((s) => {
          const files = s.files.filter((f) => f.path !== path)
          const openTabs = s.openTabs.filter((t) => t !== path)
          const fallback = files[0]?.path ?? 'main.cpp'
          const activePath = s.activePath === path ? fallback : s.activePath
          return {
            files,
            openTabs: openTabs.length ? openTabs : [activePath],
            activePath,
          }
        })
      },
      setStdin: (stdin) => set({ stdin }),
      setStdinFile: (path) => set({ stdinFile: path.trim().replace(/\\/g, '/') }),
      ensureFile: (path) => {
        const p = path.trim().replace(/\\/g, '/')
        if (!p) return
        if (!isSafePath(p) && p !== 'output.txt') return
        if (get().files.some((f) => f.path === p)) return
        set((s) => ({ files: [...s.files, { path: p, content: '' }] }))
      },
      setSettings: (next) => set((s) => ({ settings: { ...s.settings, ...next } })),
      setCompiler: (next) => set((s) => ({ compiler: { ...s.compiler, ...next } })),
      setTerminalTab: (tab) => set({ terminalTab: tab }),
      setRunStatus: (status) => set((s) => ({ runState: { ...s.runState, status } })),
      setRunResult: ({ compile, run }) =>
        set((s) => ({
          runState: {
            status: 'idle',
            compile,
            run,
            lastError: undefined,
          },
        })),
      setRunError: (message) =>
        set((s) => ({
          runState: {
            ...s.runState,
            status: 'idle',
            lastError: message,
          },
        })),
      importProject: (project) => {
        const base = project.files?.length ? project.files : defaultFiles
        const files = base.some((f) => f.path === 'output.txt')
          ? base
          : [...base, { path: 'output.txt', content: '' }]
        const entry = project.entry && files.some((f) => f.path === project.entry)
          ? project.entry
          : files[0]!.path
        set({
          files,
          activePath: entry,
          openTabs: [entry],
          stdin: '',
          stdinFile: '',
          compiler: defaultCompiler,
          runState: { status: 'idle', compile: emptyCompile },
        })
      },
      loadSnapshot: (snapshot) => {
        const base = snapshot.files?.length ? snapshot.files : defaultFiles
        const files = base.some((f) => f.path === 'output.txt')
          ? base
          : [...base, { path: 'output.txt', content: '' }]
        const entry = snapshot.entry && files.some((f) => f.path === snapshot.entry)
          ? snapshot.entry
          : files[0]!.path
        set({
          files,
          activePath: entry,
          openTabs: [entry],
          stdin: snapshot.stdin ?? '',
          stdinFile: '',
          settings: { ...defaultSettings, ...(snapshot.settings ?? {}) },
          compiler: { ...defaultCompiler, ...(snapshot.compiler ?? {}) },
          runState: { status: 'idle', compile: emptyCompile },
        })
      },
    }),
    {
      name: 'cpp-ide',
      version: 1,
      partialize: (s) => ({
        files: s.files,
        activePath: s.activePath,
        openTabs: s.openTabs,
        stdin: s.stdin,
        stdinFile: s.stdinFile,
        settings: s.settings,
        compiler: s.compiler,
      }),
    },
  ),
)
