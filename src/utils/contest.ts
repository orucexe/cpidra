export type ContestProblem = { id: string; name: string; url: string }

export type FetchProblemsResponse =
  | { ok: true; platform: string; contestId: string; problems: ContestProblem[] }
  | { ok: false; error: string }

export type SubmitResponse =
  | { ok: true; submissionId: string }
  | { ok: false; error: string }

export type StatusResponse =
  | { ok: true; verdict: string; timeMs?: number; memoryKb?: number }
  | { ok: false; error: string; verdict: string }

export type VerifyResponse =
  | { ok: true; handle?: string }
  | { ok: false; error: string }

export async function fetchContestProblems(
  url: string,
  cookies: string,
): Promise<FetchProblemsResponse> {
  const res = await fetch('/api/contest/problems', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, cookies }),
  })
  return res.json()
}

export async function submitToContest(params: {
  url: string
  cookies: string
  problemId: string
  source: string
  language: string
}): Promise<SubmitResponse> {
  const res = await fetch('/api/contest/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  })
  return res.json()
}

export async function checkSubmissionStatus(params: {
  url: string
  cookies: string
  submissionId: string
  platform?: string
}): Promise<StatusResponse> {
  const res = await fetch('/api/contest/status', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params),
  })
  return res.json()
}

export async function verifyContestCookies(
  url: string,
  cookies: string,
): Promise<VerifyResponse> {
  const res = await fetch('/api/contest/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, cookies }),
  })
  return res.json()
}

export type ProblemStatementResponse =
  | { ok: true; html: string }
  | { ok: false; error: string }

export async function fetchProblemStatement(
  url: string,
  cookies: string,
): Promise<ProblemStatementResponse> {
  const res = await fetch('/api/contest/problem-statement', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url, cookies }),
  })
  return res.json()
}
