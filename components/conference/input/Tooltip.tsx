import {
  FocusEvent,
  PointerEvent,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState
} from "react"
import { createPortal } from "react-dom"
import styled from "styled-components"

/** How long the pointer rests on something before its tip shows, in ms. */
const DELAY = 300

/** The gap, in px, a tip keeps from the window's edges. */
const EDGE = 8

/** How far a tip sits above the pointer, how far its left edge starts
 * before it, and, with no room above, how far below it, in px. */
const GAP = { x: 12, above: 10, below: 22 }

/** A small dark tip, as the "Copied!" tip is (shared/CopyEmail): placed in
 * the window's terms, over everything, the popup, its menus and the panel
 * too, and free of any card or menu edge; fading in and out where it is. */
const Tip = styled.span`
  position: fixed;
  z-index: 1100;
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.92);
  color: #fff;
  font-family: var(--maple-font-body);
  font-size: 0.75rem;
  font-weight: 400;
  line-height: 1.3;
  letter-spacing: normal;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
  opacity: 0;
  transition: opacity 0.15s linear;

  &[data-shown] {
    opacity: 1;
  }
`

type Point = { x: number; y: number }

/**
 * A short hint, in place of the browser's own title tooltip and placed as it
 * is: with a mouse, just above the pointer where it rests once the short
 * wait is over, and left there (or, `follow`, moving with the pointer while
 * it's on the thing); from the keyboard, over the thing focused. Moved in
 * only as far as the window's edges make it, and below where there's no
 * room above. Not on touch, which has no hover.
 *
 * Spread `props` on the thing the hint is for, and place `node` anywhere
 * near it. Read out as the thing's description (aria-describedby), unless
 * `describe` is false, as where its label says the same already.
 */
export function useTooltip(
  text: ReactNode | undefined,
  {
    follow = false,
    describe = true
  }: { follow?: boolean; describe?: boolean } = {}
) {
  const id = useId()
  const tip = useRef<HTMLSpanElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  // Where the pointer is, while it's on the thing; none from the keyboard.
  const pointer = useRef<Point>(undefined)
  const anchor = useRef<HTMLElement>(undefined)
  // Laid out once first wanted, unseen, so its size can be read.
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)
  const [at, setAt] = useState<Point>()

  useEffect(() => () => clearTimeout(timer.current), [])

  /** Where it goes, in the window's terms, from the pointer or the anchor. */
  const place = (): Point | undefined => {
    const el = tip.current
    if (!el) return
    const w = el.offsetWidth
    const h = el.offsetHeight
    const p = pointer.current
    const box = anchor.current?.getBoundingClientRect()
    const left = p ? p.x - GAP.x : box?.left ?? EDGE
    const over = p ? p.y - GAP.above - h : (box?.top ?? 0) - 6 - h
    const under = p ? p.y + GAP.below : (box?.bottom ?? 0) + 6
    return {
      x: Math.max(EDGE, Math.min(left, window.innerWidth - EDGE - w)),
      y: over >= EDGE ? over : under
    }
  }

  const start = () => {
    setMounted(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setAt(place())
      setShown(true)
    }, DELAY)
  }
  const stop = () => {
    clearTimeout(timer.current)
    setShown(false)
  }

  const props = text
    ? {
        ...(describe && { "aria-describedby": id }),
        onPointerEnter: (e: PointerEvent<HTMLElement>) => {
          if (e.pointerType !== "mouse") return
          pointer.current = { x: e.clientX, y: e.clientY }
          anchor.current = e.currentTarget
          start()
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          if (e.pointerType !== "mouse") return
          pointer.current = { x: e.clientX, y: e.clientY }
          if (follow && shown) setAt(place())
        },
        onPointerLeave: (e: PointerEvent<HTMLElement>) => {
          if (e.pointerType !== "mouse") return
          pointer.current = undefined
          stop()
        },
        // Keyboard focus only: a click focuses some things too.
        onFocus: (e: FocusEvent<HTMLElement>) => {
          if (!e.currentTarget.matches(":focus-visible")) return
          pointer.current = undefined
          anchor.current = e.currentTarget
          start()
        },
        onBlur: stop
      }
    : {}

  const node = text ? (
    <>
      {describe && (
        <span id={id} hidden>
          {text}
        </span>
      )}
      {mounted &&
        createPortal(
          <Tip
            ref={tip}
            aria-hidden
            data-shown={shown ? "" : undefined}
            style={at && { left: at.x, top: at.y }}
          >
            {text}
          </Tip>,
          document.body
        )}
    </>
  ) : null

  return { props, node }
}
