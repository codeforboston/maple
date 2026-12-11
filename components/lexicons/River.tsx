import { useTranslation } from "next-i18next"
import React from "react"
import { MAPLE_COLORS } from "components/lobbying/chartTheme"
import { LaneChart, LANE_HEIGHT, Scale } from "./LaneChart"
import { Deadline, Lane, Thread, ThreadPoint, toTime, Wire } from "./records"
import { Wired, WiredG } from "./Wiring"
import styles from "./lexicons.module.css"

export type ColoredThread = Thread & { color: string }

/** A step line: the measure stays in a lane until its next placement. */
const stepPath = (points: { x: number; y: number }[]) =>
  points.map((p, i) => (i === 0 ? `M${p.x},${p.y}` : `H${p.x}V${p.y}`)).join("")

/** The marker a thread ends with, by the kind of its last place. */
const End = ({
  x,
  y,
  kind,
  color
}: {
  x: number
  y: number
  kind?: string
  color: string
}) =>
  kind === "dead" ? (
    <path
      d={`M${x - 4},${y - 4}L${x + 4},${y + 4}M${x - 4},${y + 4}L${x + 4},${
        y - 4
      }`}
      stroke={MAPLE_COLORS.danger}
      strokeWidth={2}
    />
  ) : kind === "enacted" ? (
    <circle cx={x} cy={y} r={5} fill={color} />
  ) : (
    <circle cx={x} cy={y} r={4} fill="#fff" stroke={color} strokeWidth={2} />
  )

export const ThreadMarks = ({
  scale,
  thread,
  offset,
  dimmed,
  bold,
  endLane,
  describe,
  onSelect
}: {
  scale: Scale
  thread: ColoredThread
  offset: number
  dimmed: boolean
  bold: boolean
  /** The thread's last place, whose kind picks its end marker. */
  endLane?: Lane
  describe: (point: ThreadPoint) => string
  onSelect?: () => void
}) => {
  const xy = thread.points.map(p => ({
    x: scale.x(toTime(p.date)),
    y: scale.y(p.lane) + offset
  }))
  const end = xy[xy.length - 1]
  const last = thread.points[thread.points.length - 1]
  const endWires: Wire[] = [
    ...(last?.wires.filter(w => w.channel === "y") ?? []),
    ...(endLane?.kindWires ?? [])
  ]
  const d = stepPath(xy)
  return (
    <g
      opacity={dimmed ? 0.2 : 1}
      onClick={onSelect}
      style={onSelect ? { cursor: "pointer" } : undefined}
    >
      <WiredG wires={thread.wires}>
        <title>{thread.label}</title>
        <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
        <path
          d={d}
          fill="none"
          stroke={thread.color}
          strokeWidth={bold ? 3 : 2}
        />
      </WiredG>
      {thread.points.map((p, i) => (
        <WiredG key={i} wires={p.wires}>
          <circle
            cx={xy[i].x}
            cy={xy[i].y}
            r={bold ? 3.5 : 2.5}
            fill={thread.color}
          >
            <title>{describe(p)}</title>
          </circle>
        </WiredG>
      ))}
      {end ? (
        <WiredG wires={endWires}>
          <End x={end.x} y={end.y} kind={endLane?.kind} color={thread.color} />
        </WiredG>
      ) : null}
    </g>
  )
}

/** Spreads threads that share a lane so they don't draw over each other. */
export const threadOffset = (i: number, n: number) =>
  n < 2 ? 0 : (i - (n - 1) / 2) * Math.min(4, (LANE_HEIGHT - 8) / n)

export const River = ({
  lanes,
  threads,
  deadlines,
  domain,
  selected,
  onSelect,
  describe,
  ariaLabel
}: {
  lanes: Lane[]
  threads: ColoredThread[]
  deadlines: Deadline[]
  domain: [number, number]
  selected?: string
  onSelect: (uri: string) => void
  describe: (point: ThreadPoint) => string
  ariaLabel: string
}) => {
  const { t } = useTranslation("lexicons")
  const laneById = new Map(lanes.map(l => [l.id, l]))
  // The selected thread draws last, on top; each keeps its own offset.
  const ordered = threads
    .map((th, i) => ({ th, offset: threadOffset(i, threads.length) }))
    .sort((a, b) => +(a.th.uri === selected) - +(b.th.uri === selected))

  return (
    <>
      <div
        className={styles.legend}
        role="group"
        aria-label={t("river.measures")}
      >
        {threads.map(th => (
          <button
            key={th.uri}
            type="button"
            className={styles.legendButton}
            aria-pressed={th.uri === selected}
            onClick={() => onSelect(th.uri)}
            title={th.title}
          >
            <span className={styles.swatch} style={{ background: th.color }} />
            <Wired wires={th.wires}>{th.label}</Wired>
          </button>
        ))}
      </div>
      <LaneChart
        lanes={lanes}
        domain={domain}
        ariaLabel={ariaLabel}
        foot={
          deadlines.length
            ? scale =>
                deadlines.map((d, i) => (
                  <WiredG key={i} wires={d.wires}>
                    <text
                      x={scale.x(toTime(d.date))}
                      y={scale.bottom + 15}
                      fontSize={11}
                      textAnchor="middle"
                      fill={MAPLE_COLORS.accent}
                    >
                      {i + 1}
                      <title>
                        {d.date} {d.label}
                      </title>
                    </text>
                  </WiredG>
                ))
            : undefined
        }
      >
        {scale => (
          <>
            {deadlines.map((d, i) => (
              <WiredG key={i} wires={d.wires}>
                <line
                  x1={scale.x(toTime(d.date))}
                  x2={scale.x(toTime(d.date))}
                  y1={scale.top}
                  y2={scale.bottom}
                  stroke={MAPLE_COLORS.accent}
                  strokeDasharray="4 3"
                >
                  <title>
                    {d.date} {d.label}
                  </title>
                </line>
              </WiredG>
            ))}
            {ordered.map(({ th, offset }) => (
              <ThreadMarks
                key={th.uri}
                scale={scale}
                thread={th}
                offset={offset}
                dimmed={!!selected && th.uri !== selected}
                bold={th.uri === selected}
                endLane={laneById.get(th.points[th.points.length - 1]?.lane)}
                describe={describe}
                onSelect={() => onSelect(th.uri)}
              />
            ))}
          </>
        )}
      </LaneChart>
      <h3 className="h6 mt-3">{t("river.deadlines")}</h3>
      {deadlines.length ? (
        <ol className={styles.deadlines}>
          {deadlines.map((d, i) => (
            <Wired as="li" key={i} wires={d.wires}>
              <time dateTime={d.date}>{d.date}</time> {d.label}
            </Wired>
          ))}
        </ol>
      ) : (
        <p className="small text-secondary">{t("river.noDeadlines")}</p>
      )}
    </>
  )
}
