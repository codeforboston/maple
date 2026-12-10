import { useTranslation } from "next-i18next"
import React from "react"
import { MAPLE_COLORS } from "components/lobbying/chartTheme"
import { LaneChart, LANE_HEIGHT, Scale } from "./LaneChart"
import { Deadline, Lane, Thread, ThreadPoint, toTime } from "./records"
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
  endKind,
  describe,
  onSelect
}: {
  scale: Scale
  thread: ColoredThread
  offset: number
  dimmed: boolean
  bold: boolean
  /** The kind of the thread's last place, which picks its end marker. */
  endKind?: string
  describe: (point: ThreadPoint) => string
  onSelect?: () => void
}) => {
  const xy = thread.points.map(p => ({
    x: scale.x(toTime(p.date)),
    y: scale.y(p.lane) + offset
  }))
  const end = xy[xy.length - 1]
  const d = stepPath(xy)
  return (
    <g
      opacity={dimmed ? 0.2 : 1}
      onClick={onSelect}
      style={onSelect ? { cursor: "pointer" } : undefined}
    >
      <title>{thread.label}</title>
      <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
      <path
        d={d}
        fill="none"
        stroke={thread.color}
        strokeWidth={bold ? 3 : 2}
      />
      {thread.points.map((p, i) => (
        <circle
          key={i}
          cx={xy[i].x}
          cy={xy[i].y}
          r={bold ? 3.5 : 2.5}
          fill={thread.color}
        >
          <title>{describe(p)}</title>
        </circle>
      ))}
      {end ? (
        <End x={end.x} y={end.y} kind={endKind} color={thread.color} />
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
  describe: (thread: ColoredThread) => (point: ThreadPoint) => string
  ariaLabel: string
}) => {
  const { t } = useTranslation("lexicons")
  const kindOf = new Map(lanes.map(l => [l.id, l.kind]))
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
            title={th.measure.title}
          >
            <span className={styles.swatch} style={{ background: th.color }} />
            {th.label}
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
                  <text
                    key={i}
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
                ))
            : undefined
        }
      >
        {scale => (
          <>
            {deadlines.map((d, i) => (
              <line
                key={i}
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
            ))}
            {ordered.map(({ th, offset }) => (
              <ThreadMarks
                key={th.uri}
                scale={scale}
                thread={th}
                offset={offset}
                dimmed={!!selected && th.uri !== selected}
                bold={th.uri === selected}
                endKind={kindOf.get(th.points[th.points.length - 1]?.lane)}
                describe={describe(th)}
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
            <li key={i}>
              <time dateTime={d.date}>{d.date}</time> {d.label}
            </li>
          ))}
        </ol>
      ) : (
        <p className="small text-secondary">{t("river.noDeadlines")}</p>
      )}
    </>
  )
}
