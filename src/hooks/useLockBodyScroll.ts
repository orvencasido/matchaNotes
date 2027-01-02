import { useEffect } from 'react'

let activeLockCount = 0
let prevHtmlOverflow = ''
let prevBodyOverflow = ''
let prevMainOverflow = ''
let prevMainTouchAction = ''

/**
 * Prevents background page / <main> scroll-chaining on iOS Safari PWA and mobile
 * while a modal dialog is open. Reference-counted for nested modals.
 */
export function useLockBodyScroll(locked = true): void {
  useEffect(() => {
    if (!locked) return

    const html = document.documentElement
    const body = document.body
    const main = document.querySelector('main') as HTMLElement | null

    if (activeLockCount === 0) {
      prevHtmlOverflow = html.style.overflow
      prevBodyOverflow = body.style.overflow
      prevMainOverflow = main?.style.overflow ?? ''
      prevMainTouchAction = main?.style.touchAction ?? ''

      html.style.overflow = 'hidden'
      body.style.overflow = 'hidden'
      if (main) {
        main.style.overflow = 'hidden'
        main.style.touchAction = 'none'
      }
    }

    activeLockCount += 1

    return () => {
      activeLockCount = Math.max(0, activeLockCount - 1)
      if (activeLockCount === 0) {
        html.style.overflow = prevHtmlOverflow
        body.style.overflow = prevBodyOverflow
        if (main) {
          main.style.overflow = prevMainOverflow
          main.style.touchAction = prevMainTouchAction
        }
      }
    }
  }, [locked])
}
