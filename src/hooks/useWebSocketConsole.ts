import { useEffect, useRef, useState, useCallback } from 'react'

export type ConsoleMessage =
  | { type: 'ready'; sessionId: string }
  | { type: 'output'; data: string }
  | { type: 'error'; data: string }
  | { type: 'system'; data: string }
  | { type: 'exit'; code: number }
  | { type: 'compile_error'; data: string }

export function useWebSocketConsole(onMessage?: (msg: ConsoleMessage) => void) {
  const wsRef = useRef<WebSocket | null>(null)
  const onMessageRef = useRef(onMessage)
  const [isConnected, setIsConnected] = useState(false)
  const [isRunning, setIsRunning] = useState(false)

  // Keep the ref in sync without triggering effect re-runs
  onMessageRef.current = onMessage

  useEffect(() => {
    const ws = new WebSocket(`ws://${window.location.host}/ws/console`)
    wsRef.current = ws

    ws.onopen = () => setIsConnected(true)
    ws.onclose = () => setIsConnected(false)
    ws.onerror = () => setIsConnected(false)

    ws.onmessage = (event) => {
      const msg: ConsoleMessage = JSON.parse(event.data)
      if (onMessageRef.current) onMessageRef.current(msg)
      if (msg.type === 'exit' || msg.type === 'compile_error') setIsRunning(false)
    }

    return () => ws.close()
  }, []) // Stable: no dependency on onMessage

  const start = useCallback((files: any[], entry: string, language: string, stdin?: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'start', files, entry, language, stdin }))
    setIsRunning(true)
  }, [])

  const sendInput = useCallback((data: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'input', data }))
  }, [])

  const stop = useCallback(() => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return
    wsRef.current.send(JSON.stringify({ type: 'stop' }))
  }, [])

  return { isConnected, isRunning, start, sendInput, stop }
}
