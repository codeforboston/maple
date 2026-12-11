import React, { ReactNode, useEffect, useRef, useState } from "react"
import { MAPLE_COLORS } from "components/lobbying/chartTheme"
import { DAY, type Lane } from "./records"
import { Wired } from "./Wiring"
import styles from "./lexicons.module.css"

export const LANE_HEIGHT = 26
const AXIS_HEIGHT = 28
const FOOT_HEIGHT = 22
/** Below this the dates scroll sideways rather than squeeze. */
const MIN_WIDTH = 560

export type Scale = {
  x: (time: number) => number
  /** The middle of a lane. */
  y: (lane: string | undefined) => number
  top: number
  bottom: number
}

const tone = (kind: string) =>
  kind === "dead"
    ? MAPLE_COLORS.redSubtleBg
    : kind === "enacted"
    ? "#e9f4e5"
    : undefined

const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC"
})
const yearFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  timeZone: "UTC"
})

/** Month ticks, thinned so labels stay at least 56px apart. */
function ticks([lo, hi]: [number, number], pxPerDay: number) {
  const step = [1, 2, 3, 6, 12].find(m => m * 30 * pxPerDay >= 56) ?? 12
  const start = new Date(lo)
  let d = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
  const out: { time: number; label: string }[] = []
  for (; d <= hi; ) {
    const date = new Date(d)
    if (date.getUTCMonth() % step === 0)
      out.push({
        time: d,
        label:
          date.getUTCMonth() === 0 || out.length === 0
            ? `${monthFormat.format(date)} ${yearFormat.format(date)}`
            : monthFormat.format(date)
      })
    d = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
  }
  return out
}

/**
 * A procedure's places as lanes down the side and dates along the top. The
 * dates fill the room beside the labels; where there is too little, the labels
 * stay put while the dates scroll sideways, so it reads at phone width.
 */
export const LaneChart = ({
  lanes,
  domain,
  ariaLabel,
  children,
  foot
}: {
  lanes: Lane[]
  domain: [number, number]
  ariaLabel: string
  children: (scale: Scale) => ReactNode
  /** Drawn in a band under the lanes. */
  foot?: (scale: Scale) => ReactNode
}) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(MIN_WIDTH)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const measure = () => setRoom(el.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const [lo, hi] = domain
  const width = Math.max(MIN_WIDTH, room)
  const pxPerDay = width / ((hi - lo) / DAY)
  const top = AXIS_HEIGHT
  const bottom = top + lanes.length * LANE_HEIGHT
  const height = bottom + (foot ? FOOT_HEIGHT : 0)
  const row = new Map(lanes.map((l, i) => [l.id, i]))
  const scale: Scale = {
    x: time => ((time - lo) / (hi - lo)) * width,
    y: lane => top + ((row.get(lane ?? "") ?? 0) + 0.5) * LANE_HEIGHT,
    top,
    bottom
  }
  // A rule above the first lane of each kind; dead and enacted lanes tinted.
  const rows = lanes.map((lane, i) => ({
    lane,
    firstOfKind: i === 0 || lanes[i - 1].kind !== lane.kind,
    background: tone(lane.kind)
  }))

  return (
    <div className={styles.laneChart}>
      <div className={styles.laneLabels} style={{ paddingTop: top }}>
        {rows.map(({ lane, firstOfKind, background }) => (
          <Wired
            as="div"
            wires={lane.wires}
            key={lane.id}
            className={styles.laneLabel}
            style={{
              height: LANE_HEIGHT,
              background,
              borderTop: firstOfKind
                ? `1px solid ${MAPLE_COLORS.borderDefault}`
                : undefined
            }}
            title={[lane.explanation, lane.heldBy].filter(Boolean).join(" — ")}
          >
            <span className={styles.laneName}>{lane.name}</span>
            {firstOfKind ? (
              <span className={styles.laneKind}>{lane.kind}</span>
            ) : null}
          </Wired>
        ))}
      </div>
      <div className={styles.laneScroll} ref={scrollRef}>
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          style={{ display: "block" }}
        >
          {rows.map(({ lane, firstOfKind, background }, i) => {
            const y = top + i * LANE_HEIGHT
            return (
              <g key={lane.id}>
                {background ? (
                  <rect
                    x={0}
                    y={y}
                    width={width}
                    height={LANE_HEIGHT}
                    fill={background}
                  />
                ) : null}
                <line
                  x1={0}
                  x2={width}
                  y1={y}
                  y2={y}
                  stroke={
                    firstOfKind
                      ? MAPLE_COLORS.borderDefault
                      : MAPLE_COLORS.borderSubtle
                  }
                />
              </g>
            )
          })}
          <line
            x1={0}
            x2={width}
            y1={bottom}
            y2={bottom}
            stroke={MAPLE_COLORS.borderDefault}
          />
          {ticks(domain, pxPerDay).map(tick => (
            <g key={tick.time}>
              <line
                x1={scale.x(tick.time)}
                x2={scale.x(tick.time)}
                y1={top - 6}
                y2={bottom}
                stroke={MAPLE_COLORS.borderSubtle}
              />
              <text
                x={scale.x(tick.time) + 3}
                y={top - 10}
                fontSize={11}
                fill={MAPLE_COLORS.textMuted}
              >
                {tick.label}
              </text>
            </g>
          ))}
          {children(scale)}
          {foot ? foot(scale) : null}
        </svg>
      </div>
    </div>
  )
}
