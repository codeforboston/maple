import { useTranslation } from "next-i18next"
import React from "react"
import { External } from "components/links"
import { MAPLE_COLORS } from "components/lobbying/chartTheme"
import { LaneChart } from "./LaneChart"
import {
  AnatomyItem,
  Anatomy as AnatomyData,
  domain,
  Lane,
  ThreadPoint,
  toTime
} from "./records"
import { ColoredThread, ThreadMarks } from "./River"
import { Wired, WiredG } from "./Wiring"
import styles from "./lexicons.module.css"

const OUTCOME_COLORS: Record<string, string> = {
  adopted: MAPLE_COLORS.green,
  rejected: MAPLE_COLORS.danger,
  partial: MAPLE_COLORS.accent
}

/** One shape per kind of item, so the chart reads without colour. */
const Marker = ({
  item,
  x,
  y
}: {
  item: Pick<AnatomyItem, "kind" | "outcome">
  x: number
  y: number
}) => {
  switch (item.kind) {
    case "decision":
      return (
        <circle
          cx={x}
          cy={y}
          r={5}
          fill={OUTCOME_COLORS[item.outcome ?? ""] ?? MAPLE_COLORS.textMuted}
          stroke="#fff"
        />
      )
    case "meeting":
      return (
        <rect
          x={x - 4.5}
          y={y - 4.5}
          width={9}
          height={9}
          fill={MAPLE_COLORS.primary}
          stroke="#fff"
        />
      )
    case "submission":
      return (
        <path
          d={`M${x},${y - 6}L${x + 5.5},${y + 4}L${x - 5.5},${y + 4}Z`}
          fill={MAPLE_COLORS.accent}
          stroke="#fff"
        />
      )
    case "text":
      return (
        <path
          d={`M${x},${y - 6}L${x + 5},${y}L${x},${y + 6}L${x - 5},${y}Z`}
          fill={MAPLE_COLORS.periwinkle}
          stroke="#fff"
        />
      )
  }
}

const MarkerIcon = ({
  item
}: {
  item: Pick<AnatomyItem, "kind" | "outcome">
}) => (
  <svg width={14} height={14} aria-hidden="true">
    <Marker item={item} x={7} y={7} />
  </svg>
)

export const Anatomy = ({
  lanes,
  thread,
  anatomy,
  describe,
  onClose
}: {
  lanes: Lane[]
  thread: ColoredThread
  anatomy: AnatomyData
  describe: (point: ThreadPoint) => string
  onClose: () => void
}) => {
  const { t } = useTranslation("lexicons")
  const { title, form, sources } = anatomy
  const laneById = new Map(lanes.map(l => [l.id, l]))
  const kindLabel = (kind: AnatomyItem["kind"]) => t(`anatomy.kinds.${kind}`)
  const placed = anatomy.items.filter(i => i.date && i.lane)
  const span = domain([
    ...thread.points.map(p => p.date),
    ...placed.map(i => i.date!)
  ])
  // Items of one kind and outcome on the same day in the same lane are one
  // marker with a count; different kinds on that day sit side by side.
  const groups = new Map<string, AnatomyItem[]>()
  for (const item of placed) {
    const key = [item.lane, item.date, item.kind, item.outcome].join("|")
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  const perDay = new Map<string, number>()
  const marks = Array.from(groups.values()).map(items => {
    const day = `${items[0].lane}|${items[0].date}`
    const n = perDay.get(day) ?? 0
    perDay.set(day, n + 1)
    return { items, nudge: n * 11 }
  })

  return (
    <section className="mt-4 text-break" aria-labelledby="lexicons-anatomy">
      <div className="d-flex justify-content-between align-items-start gap-2">
        <div>
          <h2 id="lexicons-anatomy" className="h4 mb-1">
            <Wired wires={title.wires}>
              {t("anatomy.heading", { title: title.text })}
            </Wired>
          </h2>
          <p className="small text-secondary mb-2">
            {form ? (
              <>
                <Wired wires={form.wires}>{form.text}</Wired>
                {" · "}
              </>
            ) : null}
            <Wired wires={thread.wires}>{thread.label}</Wired>
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          onClick={onClose}
        >
          {t("anatomy.close")}
        </button>
      </div>

      <div className={styles.legend} aria-label={t("anatomy.legend")}>
        {(["decision", "meeting", "submission", "text"] as const).map(kind => (
          <span key={kind} className="d-inline-flex align-items-center gap-1">
            <MarkerIcon
              item={{
                kind,
                outcome: kind === "decision" ? "adopted" : undefined
              }}
            />
            <span className="small">{kindLabel(kind)}</span>
          </span>
        ))}
      </div>

      <LaneChart
        lanes={lanes}
        domain={span}
        ariaLabel={t("anatomy.heading", { title: title.text })}
      >
        {scale => (
          <>
            <ThreadMarks
              scale={scale}
              thread={thread}
              offset={0}
              dimmed={false}
              bold
              endLane={laneById.get(
                thread.points[thread.points.length - 1]?.lane
              )}
              describe={describe}
            />
            {marks.map(({ items, nudge }, i) => {
              const [item] = items
              const x = scale.x(toTime(item.date!)) + nudge
              const y = scale.y(item.lane)
              return (
                <WiredG key={i} wires={items.flatMap(it => it.wires)}>
                  <Marker item={item} x={x} y={y} />
                  {items.length > 1 ? (
                    <text
                      x={x + 5}
                      y={y - 5}
                      fontSize={10}
                      fill={MAPLE_COLORS.textStrong}
                    >
                      {items.length}
                    </text>
                  ) : null}
                  <title>
                    {items
                      .map(it =>
                        [it.date, kindLabel(it.kind), it.label]
                          .filter(Boolean)
                          .join(" · ")
                      )
                      .join("\n")}
                  </title>
                </WiredG>
              )
            })}
          </>
        )}
      </LaneChart>

      <div className="row mt-3">
        {anatomy.sponsors.length ? (
          <div className="col-md-6">
            <h3 className="h6">{t("anatomy.sponsors")}</h3>
            <ul className="small">
              {anatomy.sponsors.map((s, i) => (
                <Wired as="li" key={i} wires={s.wires}>
                  {s.name}
                  {s.role ? (
                    <span className="text-secondary"> ({s.role})</span>
                  ) : null}
                  {s.roles.length ? (
                    <span className="text-secondary">
                      {" "}
                      — {s.roles.join("; ")}
                    </span>
                  ) : null}
                </Wired>
              ))}
            </ul>
          </div>
        ) : null}
        {anatomy.relations.length ? (
          <div className="col-md-6">
            <h3 className="h6">{t("anatomy.relations")}</h3>
            <ul className="small">
              {anatomy.relations.map((r, i) => (
                <Wired as="li" key={i} wires={r.wires}>
                  <code>{r.type}</code> {r.label}
                </Wired>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <h3 className="h6 mt-2">{t("anatomy.record")}</h3>
      {anatomy.items.length ? (
        <ul className={styles.items}>
          {anatomy.items.map((item, i) => (
            <Wired as="li" key={i} wires={item.wires} className={styles.item}>
              <span>
                {item.date ? (
                  <time dateTime={item.date}>{item.date}</time>
                ) : (
                  t("anatomy.noDate")
                )}
              </span>
              <span title={kindLabel(item.kind)}>
                <MarkerIcon item={item} />
              </span>
              <span>
                <span className="visually-hidden">
                  {kindLabel(item.kind)}:{" "}
                </span>
                {item.label}
              </span>
              <span className={styles.itemMeta}>
                {[
                  item.outcome,
                  item.detail,
                  item.lane
                    ? t("anatomy.where", {
                        place: laneById.get(item.lane)?.name ?? item.lane
                      })
                    : undefined
                ]
                  .filter(Boolean)
                  .join(" · ")}
                {item.sources.map((s, j) => (
                  <React.Fragment key={j}>
                    {" · "}
                    <External href={s.uri} plain>
                      {s.title ?? t("anatomy.source")}
                    </External>
                  </React.Fragment>
                ))}
              </span>
            </Wired>
          ))}
        </ul>
      ) : (
        <p className="small text-secondary">{t("anatomy.nothing")}</p>
      )}

      {sources.length ? (
        <p className="small mt-3">
          {t("anatomy.sources")}:{" "}
          {sources.map((s, i) => (
            <React.Fragment key={i}>
              {i ? " · " : null}
              <Wired wires={s.wires}>
                <External href={s.uri} plain>
                  {s.title ?? s.uri}
                </External>
              </Wired>
            </React.Fragment>
          ))}
        </p>
      ) : null}
    </section>
  )
}
