import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  fetchContestProblems,
  submitToContest,
  checkSubmissionStatus,
  verifyContestCookies,
  fetchProblemStatement,
} from '@/utils/contest'
import type { ContestProblem } from '@/utils/contest'

export type Submission = {
  id: string
  problemId: string
  verdict: string
  timeMs?: number
  memoryKb?: number
  timestamp: number
  polling: boolean
}

type ContestState = {
  platform: 'codeforces' | 'vjudge' | null
  contestUrl: string
  contestId: string
  problems: ContestProblem[]
  connected: boolean
  activeProblemId: string | null
  submissions: Submission[]
  cookies: string

  // New state for starting, timing, and problem statements
  started: boolean
  timeLeft: number
  timerActive: boolean
  durationMinutes: number
  problemStatements: Record<string, { html: string; loading: boolean; error: string | null }>

  connect: (url: string) => Promise<void>
  selectProblem: (id: string) => void
  submit: (source: string, language: string) => Promise<string | null>
  pollVerdict: (submissionId: string) => void
  disconnect: () => void
  setCookies: (cookies: string) => void

  startContest: (durationMinutes: number) => void
  toggleTimer: () => void
  resetTimer: () => void
  tick: () => void
  fetchStatement: (problemId: string) => Promise<void>
}

export const useContestStore = create<ContestState>()(
  persist(
    (set, get) => ({
      platform: null,
      contestUrl: '',
      contestId: '',
      problems: [],
      connected: false,
      activeProblemId: null,
      submissions: [],
      cookies: '',

      started: false,
      timeLeft: 0,
      timerActive: false,
      durationMinutes: 120,
      problemStatements: {},

      connect: async (url: string) => {
        const cookies = get().cookies

        const result = await fetchContestProblems(url, cookies)
        if (!result.ok) {
          const err = result as { ok: false; error: string }
          throw new Error(err.error)
        }

        set({
          platform: result.platform as 'codeforces',
          contestUrl: url,
          contestId: result.contestId,
          problems: result.problems,
          connected: true,
          activeProblemId: null,
          submissions: [],
          started: false,
          timeLeft: 0,
          timerActive: false,
          durationMinutes: 120,
          problemStatements: {},
        })
      },

      selectProblem: (id: string) => {
        set({ activeProblemId: id })
        get().fetchStatement(id)
      },

      submit: async (source: string, language: string) => {
        const state = get()
        if (!state.activeProblemId) {
          throw new Error('Please select a problem first.')
        }

        const result = await submitToContest({
          url: state.contestUrl,
          cookies: state.cookies,
          problemId: state.activeProblemId,
          source,
          language,
        })

        if (!result.ok) {
          const err = result as { ok: false; error: string }
          throw new Error(err.error)
        }

        const submission: Submission = {
          id: result.submissionId,
          problemId: state.activeProblemId,
          verdict: 'In queue',
          timestamp: Date.now(),
          polling: true,
        }

        set((s) => ({
          submissions: [submission, ...s.submissions],
        }))

        // Start polling for verdict
        get().pollVerdict(result.submissionId)

        return result.submissionId
      },

      pollVerdict: (submissionId: string) => {
        const { contestUrl, cookies, platform } = get()
        const MAX_POLLS = 30
        let pollCount = 0

        const poll = async () => {
          pollCount++

          const result = await checkSubmissionStatus({
            url: contestUrl,
            cookies,
            submissionId,
            platform: platform ?? undefined,
          })

          if (result.ok) {
            const isPolling =
              (result.verdict === 'In queue' || result.verdict.includes('Running')) &&
              pollCount < MAX_POLLS

            set((s) => ({
              submissions: s.submissions.map((sub) =>
                sub.id === submissionId
                  ? {
                      ...sub,
                      verdict: result.verdict,
                      timeMs: result.timeMs,
                      memoryKb: result.memoryKb,
                      polling: isPolling,
                    }
                  : sub,
              ),
            }))

            if (isPolling) {
              setTimeout(poll, 2000)
            }
          }
        }

        setTimeout(poll, 1000)
      },

      disconnect: () => {
        set({
          platform: null,
          contestUrl: '',
          contestId: '',
          problems: [],
          connected: false,
          activeProblemId: null,
          submissions: [],
          started: false,
          timeLeft: 0,
          timerActive: false,
          durationMinutes: 120,
          problemStatements: {},
        })
      },

      setCookies: (cookies: string) => {
        set({ cookies })
      },

      startContest: (durationMinutes: number) => {
        set({
          started: true,
          timerActive: true,
          durationMinutes,
          timeLeft: durationMinutes * 60,
        })
      },

      toggleTimer: () => {
        set((s) => ({ timerActive: !s.timerActive }))
      },

      resetTimer: () => {
        set((s) => ({ timeLeft: s.durationMinutes * 60 }))
      },

      tick: () => {
        const { timerActive, timeLeft } = get()
        if (timerActive && timeLeft > 0) {
          set({ timeLeft: timeLeft - 1 })
          if (timeLeft - 1 === 0) {
            set({ timerActive: false })
          }
        }
      },

      fetchStatement: async (problemId: string) => {
        const { contestUrl, cookies, problems, problemStatements } = get()
        const problem = problems.find((p) => p.id === problemId)
        if (!problem) return

        if (problemStatements[problemId]?.html || problemStatements[problemId]?.loading) return

        set((s) => ({
          problemStatements: {
            ...s.problemStatements,
            [problemId]: { html: '', loading: true, error: null },
          },
        }))

        try {
          const res = await fetchProblemStatement(problem.url, cookies)
          if (res.ok) {
            set((s) => ({
              problemStatements: {
                ...s.problemStatements,
                [problemId]: { html: res.html, loading: false, error: null },
              },
            }))
          } else {
            const err = res as { ok: false; error: string }
            set((s) => ({
              problemStatements: {
                ...s.problemStatements,
                [problemId]: { html: '', loading: false, error: err.error },
              },
            }))
          }
        } catch (e) {
          set((s) => ({
            problemStatements: {
              ...s.problemStatements,
              [problemId]: { html: '', loading: false, error: (e as Error).message },
            },
          }))
        }
      },
    }),
    {
      name: 'cpidra-contest',
      partialize: (s) => ({
        cookies: s.cookies,
        platform: s.platform,
        contestUrl: s.contestUrl,
        contestId: s.contestId,
        problems: s.problems,
        connected: s.connected,
        activeProblemId: s.activeProblemId,
        submissions: s.submissions,
        started: s.started,
        timeLeft: s.timeLeft,
        timerActive: s.timerActive,
        durationMinutes: s.durationMinutes,
        problemStatements: s.problemStatements,
      }),
    },
  ),
)
