interface Window {
  MathJax?: {
    typesetPromise?: (elements?: HTMLElement[]) => Promise<void>
    typeset?: (elements?: HTMLElement[]) => void
    startup?: {
      defaultPageReady: () => Promise<void>
    }
  }
}
