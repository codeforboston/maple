import { useTranslation } from "next-i18next"
import React from "react"
import {
  constraints,
  Lexicon,
  objectOf,
  refTarget,
  shortField,
  typeOf
} from "./fields"
import styles from "./lexicons.module.css"

/** The anchor of a def on the reference: `measure-identifier`. */
const anchor = (nsid: string, def: string) => `${shortField(nsid)}-${def}`

/** A property's type, with a ref linked to the def it names. */
const Type = ({ nsid, prop }: { nsid: string; prop: any }) => {
  const inner = prop.type === "array" ? prop.items : prop
  if (inner?.type !== "ref") return <>{typeOf(prop, nsid)}</>
  const target = refTarget(nsid, inner.ref)
  return (
    <>
      <a href={`#${anchor(target.nsid, target.def)}`}>{typeOf(inner, nsid)}</a>
      {prop.type === "array" ? "[]" : null}
    </>
  )
}

const Constraints = ({ prop }: { prop: any }) => {
  const list = constraints(prop)
  return list.length ? (
    <div className={styles.refConstraints}>{list.join(" · ")}</div>
  ) : null
}

const Def = ({
  nsid,
  name,
  node
}: {
  nsid: string
  name: string
  node: any
}) => {
  const { t } = useTranslation("lexicons")
  const object = objectOf(node)
  const required = new Set<string>(object.required ?? [])
  const properties = Object.entries<any>(object.properties ?? {})
  const kind =
    node.type === "record"
      ? t("reference.record", { key: node.key })
      : node.type === "object"
      ? t("reference.object")
      : null
  return (
    <section id={anchor(nsid, name)} className={styles.refDef}>
      <h4 className={styles.refDefName}>
        <code>{name}</code>{" "}
        <span className={styles.refDefKind}>
          {kind ?? <Type nsid={nsid} prop={node} />}
        </span>
      </h4>
      {node.description ? (
        <p className="small mb-1">{node.description}</p>
      ) : null}
      {kind ? null : <Constraints prop={node} />}
      {properties.length ? (
        <table className={styles.refTable}>
          <thead>
            <tr>
              <th>{t("reference.field")}</th>
              <th>{t("reference.type")}</th>
              <th>{t("reference.about")}</th>
            </tr>
          </thead>
          <tbody>
            {properties.map(([property, prop]) => (
              <tr key={property}>
                <td>
                  <code>{property}</code>
                  {required.has(property) ? (
                    <span className={styles.refRequired}>
                      {" "}
                      {t("reference.required")}
                    </span>
                  ) : null}
                </td>
                <td className={styles.refType}>
                  <Type nsid={nsid} prop={prop} />
                </td>
                <td>
                  {prop.description}
                  <Constraints prop={prop} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  )
}

/** Every lexicon as a plain document: its defs, and each def's fields with
 * their types, descriptions and constraints. */
export const Reference = ({ lexicons }: { lexicons: Lexicon[] }) => {
  const { t } = useTranslation("lexicons")
  return (
    <div>
      <p className="text-secondary" style={{ maxWidth: "48em" }}>
        {t("reference.intro")}
      </p>
      <nav aria-label={t("reference.index")} className="mb-4">
        <ul className={styles.refIndex}>
          {lexicons.map(doc => (
            <li key={doc.id}>
              <a href={`#${shortField(doc.id)}`}>{shortField(doc.id)}</a>
            </li>
          ))}
        </ul>
      </nav>
      {lexicons.map(doc => (
        <section
          key={doc.id}
          id={shortField(doc.id)}
          className={styles.refLexicon}
        >
          <h3 className="h5 mb-1">
            <code>{shortField(doc.id)}</code>
          </h3>
          <p className={styles.refNsid}>{doc.id}</p>
          {doc.description ? <p>{doc.description}</p> : null}
          {Object.entries(doc.defs).map(([name, node]) => (
            <Def key={name} nsid={doc.id} name={name} node={node} />
          ))}
        </section>
      ))}
    </div>
  )
}
