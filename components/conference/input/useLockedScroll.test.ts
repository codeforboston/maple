import { renderHook } from "@testing-library/react"
import { useLockedScroll } from "./useLockedScroll"

afterEach(() => {
  document.body.style.overflow = ""
})

describe("useLockedScroll", () => {
  it("holds the page still while locked, and lets it go after", () => {
    const lock = renderHook(() => useLockedScroll(true))
    expect(document.body.style.overflow).toBe("hidden")
    lock.unmount()
    expect(document.body.style.overflow).toBe("")
  })

  it("lets the page go only once nothing covers it, whichever closes first", () => {
    // The popup, then the panel over it, the popup closing first.
    const popup = renderHook(() => useLockedScroll(true))
    const panel = renderHook(() => useLockedScroll(true))
    popup.unmount()
    expect(document.body.style.overflow).toBe("hidden")
    panel.unmount()
    expect(document.body.style.overflow).toBe("")
  })

  it("leaves the page alone while not locked", () => {
    renderHook(() => useLockedScroll(false))
    expect(document.body.style.overflow).toBe("")
  })
})
