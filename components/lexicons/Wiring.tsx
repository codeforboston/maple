import clsx from "clsx"
import { useTranslation } from "next-i18next"
import React, {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState
} from "react"
import { collectionOf, Field, Lexicons, rkey, shortField } from "./fields"
import type { Wire } from "./records"
import styles from "./lexicons.module.css"

/** What is pointed at: a mark, by the reads that drew it, or a field. */
type Focus = { wires?: Wire[]; field?: string }

type Wiring = {
  lexicons: Lexicons
  focus?: Focus
  pinned: boolean
  /** The fields that light marks: a pointed mark's, or the pointed field. */
  lit?: Set<string>
  chainOf: (w: Wire) => readonly string[]
  point: (focus: Focus | undefined) => void
  pin: (focus: Focus) => void
  register: (id: string, wires: Wire[] | undefined) => void
  /** The reads of every mark drawn now, by mark, and a count of changes. */
  marks: Map<string, Wire[]>
  version: number
}

const WiringContext = createContext<Wiring | false>(false)

const wiresKey = (wires: Wire[]) =>
  wires.map(w => `${w.channel} ${w.uri} ${w.path.join(".")}`).join("\n")

const sameFocus = (a?: Focus, b?: Focus) =>
  a === b ||
  (!!a &&
    !!b &&
    a.field === b.field &&
    !!a.wires === !!b.wires &&
    (!a.wires || wiresKey(a.wires) === wiresKey(b.wires!)))

/** The record an at-uri field points at. */
const RecordName = ({ nsid }: { nsid?: string }) =>
  nsid ? <span className={styles.refRecord}>{shortField(nsid)}</span> : null

/** Turns wiring on, or off, for the marks inside it. */
export const WiringProvider = ({
  on,
  lexicons,
  children
}: {
  on: boolean
  lexicons: Lexicons
  children: ReactNode
}) => {
  const [focus, setFocus] = useState<Focus>()
  const [pinned, setPinned] = useState(false)
  const marks = useRef(new Map<string, Wire[]>()).current
  const [version, setVersion] = useState(0)

  const chainOf = useCallback(
    (w: Wire) => lexicons.chain(collectionOf(w.uri), w.path),
    [lexicons]
  )
  const register = useCallback(
    (id: string, wires: Wire[] | undefined) => {
      if (wires) marks.set(id, wires)
      else marks.delete(id)
      setVersion(v => v + 1)
    },
    [marks]
  )
  const point = useCallback(
    (next: Focus | undefined) => {
      if (!pinned) setFocus(prev => (sameFocus(prev, next) ? prev : next))
    },
    [pinned]
  )
  const pin = useCallback(
    (next: Focus) => {
      const again = pinned && sameFocus(focus, next)
      setPinned(!again)
      setFocus(again ? undefined : next)
    },
    [pinned, focus]
  )

  useEffect(() => {
    if (on) return
    setPinned(false)
    setFocus(undefined)
  }, [on])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      setPinned(false)
      setFocus(undefined)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [])

  const lit = useMemo(
    () =>
      focus?.field
        ? new Set([focus.field])
        : focus?.wires
        ? new Set(focus.wires.map(w => chainOf(w).at(-1)!))
        : undefined,
    [focus, chainOf]
  )

  return (
    <WiringContext.Provider
      value={
        on && {
          lexicons,
          focus,
          pinned,
          lit,
          chainOf,
          point,
          pin,
          register,
          marks,
          version
        }
      }
    >
      {children}
    </WiringContext.Provider>
  )
}

/**
 * Makes an element a mark when wiring is on: it registers the reads that drew
 * it, points at them on hover or focus, pins them on click, and says whether
 * the pointed fields light it. Marks do not nest.
 */
export function useWired(wires: Wire[]) {
  const ctx = useContext(WiringContext)
  const id = useId()
  const key = ctx ? wiresKey(wires) : ""
  const register = ctx ? ctx.register : undefined
  const latest = useRef(wires)
  latest.current = wires
  useEffect(() => {
    if (!register) return
    register(id, latest.current)
    return () => register(id, undefined)
  }, [register, id, key])

  if (!ctx) return { lit: undefined, props: {} }
  const { lit, chainOf, point, pin } = ctx
  const enter = () => point({ wires })
  const leave = () => point(undefined)
  return {
    lit: lit ? wires.some(w => chainOf(w).some(f => lit.has(f))) : undefined,
    props: {
      tabIndex: 0,
      onPointerEnter: enter,
      onPointerLeave: leave,
      onFocus: enter,
      onBlur: leave,
      onClick: () => pin({ wires })
    }
  }
}

/** A group of SVG marks drawn from `wires`. */
export const WiredG = ({
  wires,
  children
}: {
  wires: Wire[]
  children: ReactNode
}) => {
  const { lit, props } = useWired(wires)
  return (
    <g opacity={lit === false ? 0.15 : undefined} {...props}>
      {children}
    </g>
  )
}

/** Text drawn from `wires`. */
export const Wired = ({
  wires,
  as: Tag = "span",
  className,
  style,
  title,
  children
}: {
  wires: Wire[]
  as?: "span" | "li" | "div"
  className?: string
  style?: React.CSSProperties
  title?: string
  children: ReactNode
}) => {
  const { lit, props } = useWired(wires)
  return (
    <Tag
      style={style}
      title={title}
      className={clsx(
        className,
        lit === true && styles.lit,
        lit === false && styles.unlit
      )}
      {...props}
    >
      {children}
    </Tag>
  )
}

const pathText = (path: Wire["path"]) =>
  path
    .map(s => (typeof s === "number" ? `[${s}]` : `.${s}`))
    .join("")
    .slice(1)

/** The lexicons beside the drawing: what the pointed mark was drawn from, and
 * every field with the marks it draws now. */
export const WiringPanel = () => {
  const { t } = useTranslation("lexicons")
  const ctx = useContext(WiringContext) as Wiring
  const { lexicons, focus, pinned, chainOf, point, pin, marks, version } = ctx

  const [fields, byLexicon] = useMemo(() => {
    const fields = lexicons.fields()
    const byLexicon = new Map<string, Field[]>()
    for (const f of fields) {
      const list = byLexicon.get(f.lexicon)
      if (list) list.push(f)
      else byLexicon.set(f.lexicon, [f])
    }
    return [fields, byLexicon] as const
  }, [lexicons])

  const counts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const wires of marks.values())
      for (const f of new Set(wires.flatMap(w => chainOf(w))))
        counts.set(f, (counts.get(f) ?? 0) + 1)
    return counts
    // version counts changes to marks, which is mutated in place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marks, version, chainOf])

  const pointedChains = new Set(focus?.wires?.flatMap(w => chainOf(w)))
  const field = focus?.field && fields.find(f => f.id === focus.field)

  return (
    <aside className={styles.wiring} aria-label={t("wiring.heading")}>
      <h2 className="h6">{t("wiring.heading")}</h2>
      <div className={styles.pointed} aria-live="polite">
        {focus?.wires ? (
          <>
            <p className="small mb-1">
              {t(pinned ? "wiring.pinnedMark" : "wiring.pointedMark")}
            </p>
            <ul className={styles.wires}>
              {focus.wires.map((w, i) => (
                <li key={i}>
                  <span className={styles.channel}>
                    {t(`wiring.channels.${w.channel}`)}
                  </span>{" "}
                  <code>{shortField(chainOf(w).at(-1)!)}</code>
                  {w.inferred ? (
                    <span className={styles.inferred}>
                      {" "}
                      {t("wiring.inferred")}
                    </span>
                  ) : null}
                  <div className={styles.wireAt}>
                    {rkey(w.uri)} {pathText(w.path)}
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : field ? (
          <>
            <p className="small mb-1">
              <code>{shortField(field.id)}</code> {field.type}
              <RecordName nsid={field.pointsAt} />
            </p>
            {field.description ? (
              <p className={styles.wireAt}>{field.description}</p>
            ) : null}
          </>
        ) : (
          <p className="small text-secondary mb-0">{t("wiring.prompt")}</p>
        )}
      </div>
      <p className="small text-secondary">{t("wiring.colour")}</p>
      {Array.from(byLexicon.entries()).map(([lexicon, list]) => (
        <section key={lexicon}>
          <h3 className={styles.lexiconName}>{shortField(lexicon)}</h3>
          <ul className={styles.fields}>
            {list.map(f => {
              const n = counts.get(f.id) ?? 0
              return (
                <li
                  key={f.id}
                  tabIndex={0}
                  title={f.description}
                  className={clsx(
                    styles.field,
                    (focus?.field === f.id || pointedChains.has(f.id)) &&
                      styles.lit,
                    n === 0 && styles.drawsNothing
                  )}
                  onPointerEnter={() => point({ field: f.id })}
                  onPointerLeave={() => point(undefined)}
                  onFocus={() => point({ field: f.id })}
                  onBlur={() => point(undefined)}
                  onClick={() => pin({ field: f.id })}
                >
                  <code>
                    {f.def === "main" ? "" : `${f.def}.`}
                    {f.property}
                  </code>
                  <span className={styles.fieldType}>
                    {f.type}
                    <RecordName nsid={f.pointsAt} />
                  </span>
                  <span className={styles.fieldCount}>
                    {n ? t("wiring.marks", { count: n }) : t("wiring.nothing")}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </aside>
  )
}
