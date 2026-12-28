import "@testing-library/jest-dom"
import { act, fireEvent, render, screen } from "@testing-library/react"
import { useTooltip } from "./Tooltip"

const label = "View User"

function Thing({ text }: { text?: string }) {
  const tip = useTooltip(text)
  return (
    <button type="button" {...tip.props}>
      {label}
      {tip.node}
    </button>
  )
}

const tipOf = () => document.querySelector<HTMLElement>("body > span")

// jsdom has no PointerEvent, so a pointer's type would be lost; this one
// keeps it.
class TestPointerEvent extends MouseEvent {
  pointerType: string
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerType = init.pointerType ?? ""
  }
}
beforeAll(() => {
  Object.assign(window, { PointerEvent: TestPointerEvent })
})

beforeEach(() => jest.useFakeTimers())
afterEach(() => jest.useRealTimers())

describe("useTooltip", () => {
  it("is the thing's description", () => {
    render(<Thing text="This profile is private." />)
    expect(screen.getByRole("button")).toHaveAccessibleDescription(
      "This profile is private."
    )
  })

  it("shows by the pointer after a moment, and stays where it showed", () => {
    render(<Thing text="This profile is private." />)
    const button = screen.getByRole("button")
    fireEvent.pointerOver(button, {
      pointerType: "mouse",
      clientX: 100,
      clientY: 200
    })
    expect(tipOf()).not.toHaveAttribute("data-shown")
    act(() => jest.advanceTimersByTime(300))
    expect(tipOf()).toHaveAttribute("data-shown")
    const { left, top } = tipOf()!.style
    fireEvent.pointerMove(button, {
      pointerType: "mouse",
      clientX: 160,
      clientY: 200
    })
    expect(tipOf()!.style.left).toBe(left)
    expect(tipOf()!.style.top).toBe(top)
    fireEvent.pointerOut(button, { pointerType: "mouse" })
    expect(tipOf()).not.toHaveAttribute("data-shown")
  })

  it("doesn't show for a pass that leaves before the moment is up", () => {
    render(<Thing text="This profile is private." />)
    const button = screen.getByRole("button")
    fireEvent.pointerOver(button, { pointerType: "mouse" })
    fireEvent.pointerOut(button, { pointerType: "mouse" })
    act(() => jest.advanceTimersByTime(300))
    expect(tipOf()).not.toHaveAttribute("data-shown")
  })

  it("doesn't show on touch", () => {
    render(<Thing text="This profile is private." />)
    fireEvent.pointerOver(screen.getByRole("button"), { pointerType: "touch" })
    act(() => jest.advanceTimersByTime(300))
    expect(tipOf()).toBeNull()
  })

  it("adds nothing without words", () => {
    render(<Thing />)
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-describedby")
  })
})
