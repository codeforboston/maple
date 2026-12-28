import { useEffect } from "react"

// How many things cover the page now, as the popup and the panel can at once.
let locks = 0
// The page's own overflow from before the first of them, put back after the
// last.
let before = ""

/** Holds the page still while something covers it, and lets it go once
 * nothing does, whichever closes first. Each lock putting back what it found
 * left the page stuck when the panel opened over the closing popup. */
export function useLockedScroll(locked: boolean) {
  useEffect(() => {
    if (!locked) return
    if (locks++ === 0) {
      before = document.body.style.overflow
      document.body.style.overflow = "hidden"
    }
    return () => {
      if (--locks === 0) document.body.style.overflow = before
    }
  }, [locked])
}
