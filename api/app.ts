import express, {
  type Request,
  type Response,
  type NextFunction,
} from 'express'
import cors from 'cors'
import path from 'path'
import dotenv from 'dotenv'
import { fileURLToPath } from 'url'
import compileRunRoutes from './routes/compileRun.js'
import formatRoutes from './routes/format.js'
import samplesRoutes from './routes/samples.js'
import contestRoutes from './routes/contest.js'

// for esm mode
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// load env
dotenv.config()

// Prefer project-local Playwright browsers (so root/user servers share the same install)
const projectPlaywrightPath = path.resolve(__dirname, '../.playwright')
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = projectPlaywrightPath
}

// Ensure compiler/format tools are on PATH
if (process.platform === 'win32') {
  // MSYS2 ucrt64 tools (g++, clang-format)
  const msys2Bin = 'C:\\msys64\\ucrt64\\bin'
  if (!process.env.PATH?.includes(msys2Bin)) {
    process.env.PATH = `${msys2Bin};${process.env.PATH ?? ''}`
  }
} else {
  // Project-local bin + common user install locations
  const extraBins = [
    path.resolve(__dirname, '../bin'),
    path.join(process.env.HOME || '', '.local/bin'),
    path.join(process.env.HOME || '', '.grok/bin'),
  ].filter((p) => p && !p.endsWith(path.sep))
  const pathParts = (process.env.PATH ?? '').split(path.delimiter)
  for (const bin of extraBins) {
    if (bin && !pathParts.includes(bin)) pathParts.unshift(bin)
  }
  process.env.PATH = pathParts.join(path.delimiter)
}

const app: express.Application = express()

app.use(cors())
app.use(express.json({ limit: '2mb' }))
app.use(express.urlencoded({ extended: true, limit: '2mb' }))

// per-IP rate limiter
const rateLimitMap = new Map<string, { count: number; resetAt: number }>()
const RATE_LIMIT_WINDOW_MS = 60_000 // 1 minute
const RATE_LIMIT_MAX = 120 // max 120 requests per minute per IP

function rateLimit(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown'
  const now = Date.now()
  const entry = rateLimitMap.get(ip)

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS })
    next()
    return
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    res.status(429).json({ success: false, error: 'Too many requests. Try again later.' })
    return
  }

  entry.count++
  next()
}

// Clean up stale rate limit entries every 5 minutes
setInterval(() => {
  const now = Date.now()
  for (const [ip, entry] of rateLimitMap) {
    if (now > entry.resetAt) rateLimitMap.delete(ip)
  }
}, 300_000)

// routes
app.use('/api/compile-run', rateLimit, compileRunRoutes)
app.use('/api/format', rateLimit, formatRoutes)
app.use('/api/samples', rateLimit, samplesRoutes)
app.use('/api/contest', rateLimit, contestRoutes)

// health
app.use(
  '/api/health',
  (req: Request, res: Response, next: NextFunction): void => {
    res.status(200).json({
      success: true,
      message: 'ok',
    })
  },
)

// error handler
app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
  if (process.env.NODE_ENV !== 'production') {
    console.error(error)
  }
  const statusCode =
    typeof (error as unknown as { statusCode?: unknown }).statusCode === 'number'
      ? ((error as unknown as { statusCode: number }).statusCode ?? 500)
      : 500
  res.status(statusCode).json({
    success: false,
    error: statusCode === 400 ? 'Bad request' : 'Server internal error',
  })
})

// 404
app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    error: 'API not found',
  })
})

export default app
