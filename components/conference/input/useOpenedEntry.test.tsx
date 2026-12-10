import { act, renderHook } from "@testing-library/react"
import type { ConferenceTestimony } from "components/db"
import { useOpenedEntry } from "./useOpenedEntry"

// The address the hook reads, set by each test; and what it asked of the
// router.
const mockRouter = {
  query: {} as Record<string, string>,
  push: jest.fn(async () => true),
  replace: jest.fn(async () => true),
  back: jest.fn()
}
jest.mock("next/router", () => ({
  __esModule: true,
  useRouter: () => mockRouter
}))

const entry = (n: number) => ({ id: `t${n}` } as unknown as ConferenceTestimony)
const items = [entry(1), entry(2)]
const quiet = { shallow: true, scroll: false }

const mount = (query: Record<string, string> = {}) => {
  mockRouter.query = query
  return renderHook(() => useOpenedEntry(items))
}

beforeEach(() => {
  mockRouter.push.mockClear()
  mockRouter.replace.mockClear()
  mockRouter.back.mockClear()
})

describe("useOpenedEntry", () => {
  it("reads the opened entry and its tab from the address", () => {
    const { result } = mount({ input: "t2", view: "cosigns" })
    expect(result.current.opened).toBe(items[1])
    expect(result.current.openedView).toBe("cosigns")
  })

  it("opens on the entry's own tab unless the address names the other", () => {
    expect(mount({ input: "t1" }).result.current.openedView).toBe("input")
    expect(mount().result.current.opened).toBeUndefined()
  })

  it("marks the page's place, then adds the entry's address", async () => {
    const { result } = mount()
    await act(async () => result.current.setOpened(items[0], "cosigns"))
    expect(mockRouter.replace).toHaveBeenCalledWith("/", undefined, quiet)
    expect(mockRouter.push).toHaveBeenCalledWith(
      "/?input=t1&view=cosigns",
      undefined,
      quiet
    )
  })

  it("closes by stepping back over the address it added", async () => {
    const { result } = mount()
    await act(async () => result.current.setOpened(items[0]))
    act(() => result.current.closeOpened())
    expect(mockRouter.back).toHaveBeenCalledTimes(1)
  })

  it("closes a pasted link by taking the entry out of the address", () => {
    const { result } = mount({ input: "t1" })
    act(() => result.current.closeOpened())
    expect(mockRouter.back).not.toHaveBeenCalled()
    expect(mockRouter.replace).toHaveBeenCalledWith("/", undefined, quiet)
  })

  it("changes tab in the address's place", () => {
    const { result } = mount({ input: "t1" })
    act(() => result.current.setOpenedView("cosigns"))
    expect(mockRouter.push).not.toHaveBeenCalled()
    expect(mockRouter.replace).toHaveBeenCalledWith(
      "/?input=t1&view=cosigns",
      undefined,
      quiet
    )
  })

  it("goes back through the entries the popup came through, to the tab each was on", () => {
    const { result, rerender } = mount({ input: "t1", view: "cosigns" })
    expect(result.current.backInPopup).toBeUndefined()
    act(() => result.current.openFromPopup(items[1]))
    expect(mockRouter.replace).toHaveBeenLastCalledWith(
      "/?input=t2",
      undefined,
      quiet
    )
    mockRouter.query = { input: "t2" }
    rerender()
    act(() => result.current.backInPopup?.())
    expect(mockRouter.replace).toHaveBeenLastCalledWith(
      "/?input=t1&view=cosigns",
      undefined,
      quiet
    )
    expect(result.current.backInPopup).toBeUndefined()
  })

  describe("a cosign", () => {
    const cosign = {
      id: "c1",
      cosignOfId: "t1"
    } as unknown as ConferenceTestimony
    const withCosign = (query: Record<string, string>) => {
      mockRouter.query = query
      return renderHook(() => useOpenedEntry([...items, cosign]))
    }

    it("opens as its input, on Cosigners' Posts with it picked", () => {
      const { result } = withCosign({ input: "c1" })
      expect(result.current.opened).toBe(items[0])
      expect(result.current.pickedCosign).toBe(cosign)
      expect(result.current.openedView).toBe("cosigns3")
    })

    it("opened from its input's popup adds no way back, the popup being the same", () => {
      const { result } = withCosign({ input: "t1", view: "cosigns" })
      act(() => result.current.openFromPopup(cosign))
      expect(result.current.backInPopup).toBeUndefined()
    })
  })

  it("hides the popup card's cosigns again each time another entry shows", () => {
    const { result } = mount({ input: "t1" })
    act(() => result.current.setPopupListOpen(true))
    expect(result.current.popupListOpen).toBe(true)
    act(() => result.current.openFromPopup(items[1]))
    expect(result.current.popupListOpen).toBe(false)
  })
})
