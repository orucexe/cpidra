// Set PLAYWRIGHT_BROWSERS_PATH before Playwright loads (ESM hoisting edge case)
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Prefer project-local Playwright browsers
const projectPlaywrightPath = path.resolve(__dirname, '../.playwright')
process.env.PLAYWRIGHT_BROWSERS_PATH = projectPlaywrightPath

// Now dynamically import the app (which transitively imports Playwright)
const { default: app } = await import('./app.js')
const { WebSocketServer } = await import('ws')
const { setupConsoleWebSocket } = await import('./routes/console.js')

// start server
const PORT = process.env.PORT || 3001

const server = app.listen(PORT, () => {
  console.log(`Server ready on port ${PORT}`)
  console.log(`Playwright browsers path: ${process.env.PLAYWRIGHT_BROWSERS_PATH}`)
})

// Setup WebSocket server for interactive console
const wss = new WebSocketServer({ server, path: '/ws/console' })
setupConsoleWebSocket(wss)
console.log('WebSocket console server ready at /ws/console')

// close handlers
process.on('SIGTERM', () => {
  console.log('SIGTERM signal received')
  server.close(() => {
    console.log('Server closed')
    process.exit(0)
  })
})

process.on('SIGINT', () => {
  console.log('SIGINT signal received')
  server.close(() => {
    console.log('Server closed')
    process.exit(0)
  })
})

export default app
