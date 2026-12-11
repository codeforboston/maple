import { useTranslation } from "next-i18next"
import React from "react"
import {
  constraints,
  Def,
  defKey,
  itemsOf,
  Lexicons,
  objectOf,
  shortField,
  valuesOf,
  typeOf
} from "./fields"
import styles from "./lexicons.module.css"

/** What a property or def is: its description, its limits, and the values
 * it takes, each with its token's meaning. */
const About = ({ prop, lexicons }: { prop: any; lexicons: Lexicons }) => {
  const { t } = useTranslation("lexicons")
  const limits = constraints(prop)
  const inner = itemsOf(prop)
  const values = valuesOf(inner)
  return (
    <>
      {prop.description ? (
        <p className={styles.refAbout}>{prop.description}</p>
      ) : null}
      {limits.length ? (
        <div className={styles.refConstraints}>{limits.join(" · ")}</div>
      ) : null}
      {values ? (
        <>
          <div className={styles.refConstraints}>
            {t(inner.enum ? "reference.oneOf" : "reference.known")}
          </div>
          <dl className={styles.refValues}>
            {values.map(token => (
              <React.Fragment key={token}>
                <dt>
                  <code>{lexicons.valueName(token)}</code>
                </dt>
                <dd>{lexicons.def(token).node.description}</dd>
              </React.Fragment>
            ))}
          </dl>
        </>
      ) : null}
    </>
  )
}

type Walk = { lexicons: Lexicons; seen: string[] }

/** The def a property refers to, through an array, unless it is already open
 * above it. */
const opens = ({ lexicons, seen }: Walk, nsid: string, prop: any) => {
  const to = lexicons.deref(nsid, itemsOf(prop))
  return to && !seen.includes(to.key) ? to : undefined
}

/** A def opened in place under the field that refers to it: what it is, the
 * def it refers to in turn, and its own fields. */
const Inside = ({ to, ...walk }: Walk & { to: Def }) => {
  const here = { ...walk, seen: [...walk.seen, to.key] }
  const next = opens(here, to.nsid, to.node)
  return (
    <>
      <About prop={to.node} lexicons={walk.lexicons} />
      {next ? <Inside {...here} to={next} /> : null}
      <Fields {...walk} at={to} />
    </>
  )
}

/** The fields of a def, each with its name, whether it is required and its
 * type on a line, then what it is. A field whose type is another def opens in
 * place to show it. */
const Fields = ({ at, ...walk }: Walk & { at: Def }) => {
  const { t } = useTranslation("lexicons")
  const object = objectOf(at.node)
  const properties = Object.entries<any>(object.properties ?? {})
  if (!properties.length) return null
  const required = new Set<string>(object.required ?? [])
  const inner = { ...walk, seen: [...walk.seen, at.key] }
  return (
    <ul className={styles.refFields}>
      {properties.map(([name, prop]) => {
        const line = (
          <>
            <span className={styles.refHead}>
              <code>{name}</code>
              {required.has(name) ? (
                <span className={styles.refRequired}>
                  {t("reference.required")}
                </span>
              ) : null}
              <span className={styles.refType}>{typeOf(prop, at.nsid)}</span>
            </span>
            <About prop={prop} lexicons={walk.lexicons} />
          </>
        )
        const to = opens(inner, at.nsid, prop)
        return (
          <li
            key={name}
            data-field={`${at.key}.${name}`}
            className={styles.refField}
          >
            {to ? (
              <details>
                <summary>{line}</summary>
                <div className={styles.refInside}>
                  <Inside {...inner} to={to} />
                </div>
              </details>
            ) : (
              line
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Every record lexicon as a page: its record's fields, each opening in place
 * onto the defs it refers to. Shared and secondary defs appear only there. */
export const Reference = ({ lexicons }: { lexicons: Lexicons }) => {
  const { t } = useTranslation("lexicons")
  return (
    <>
      <p className="text-secondary" style={{ maxWidth: "48em" }}>
        {t("reference.intro")}
      </p>
      <div className={styles.refPages}>
        {lexicons.records().map(doc => {
          const main = doc.defs.main
          return (
            <details
              key={doc.id}
              id={shortField(doc.id)}
              className={styles.refPage}
              open
            >
              <summary className={styles.refTitle}>
                <code>{shortField(doc.id)}</code>
                <span className={styles.refNsid}>{doc.id}</span>
              </summary>
              <p className={styles.refAbout}>
                {main.description ?? doc.description}
              </p>
              <p className={styles.refKey}>
                {t("reference.key", { key: main.key })}
              </p>
              <Fields
                lexicons={lexicons}
                seen={[]}
                at={{
                  nsid: doc.id,
                  def: "main",
                  key: defKey(doc.id, "main"),
                  node: main
                }}
              />
            </details>
          )
        })}
      </div>
    </>
  )
}
