/**
 * The lexicons as a list of fields, and the field a path into a record reads.
 * A field is one property of one object definition: `nsid#def.property`.
 */

export type Lexicon = {
  id: string
  description?: string
  defs: Record<string, any>
}

export type Field = {
  id: string
  lexicon: string
  def: string
  property: string
  type: string
  /** The record lexicon an at-uri field points at. */
  pointsAt?: string
  description?: string
}

export type Path = (string | number)[]

/** The ple lexicons' namespace. */
export const PLE = "org.mapletestimony.ple"

/** A field id without the ple namespace: `measure#event.date`. */
export const shortField = (id: string) =>
  id.startsWith(`${PLE}.`) ? id.slice(PLE.length + 1) : id

/** An at-uri property names the record it points at last in its
 * description, in parentheses, as atproto's own lexicons do: "Reference
 * (AT-URI) to the list record (app.bsky.graph.list)." The schema has no
 * keyword for it. */
const POINTS_AT = /\s*\(([\w.]+)\)$/

/** The record lexicon an at-uri property, or a list of them, points at, if
 * it names one. */
export const pointsAt = (prop: any): string | undefined =>
  itemsOf(prop).format === "at-uri"
    ? POINTS_AT.exec(prop.description ?? "")?.[1]
    : undefined

/** A property's description without the record an at-uri names, which a
 * reader is shown as a link instead. */
export const describe = (prop: any): string | undefined =>
  pointsAt(prop) ? prop.description.replace(POINTS_AT, "") : prop.description

/** The collection an at-uri names: at://authority/collection/rkey. */
export const collectionOf = (uri: string) => uri.split("/")[3]

/** The record key an at-uri names. */
export const rkey = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1)

/** The def a ref in the lexicon `from` names: `#event` is local, and a bare
 * nsid names its main def. */
export const refTarget = (from: string, ref: string) => {
  const [nsid, def = "main"] = ref.startsWith("#")
    ? [from, ref.slice(1)]
    : ref.split("#")
  return { nsid, def }
}

/** A def's object: a record's record, or the def itself. */
export const objectOf = (node: any) =>
  node.type === "record" ? node.record : node

/** What a property holds: an array's items, or the property itself. */
export const itemsOf = (prop: any) =>
  prop.type === "array" ? prop.items : prop

/** A def's key: `nsid#def`. A field's id adds `.property` to it. */
export const defKey = (nsid: string, def: string) => `${nsid}#${def}`

export type Def = { nsid: string; def: string; key: string; node: any }

/** A property's type as the lexicons' readers say it: `string (at-uri)`,
 * `measure#identifier[]`, with a ref named from the lexicon `from`. */
export const typeOf = (prop: any, from: string): string => {
  const inner = itemsOf(prop)
  const ref = inner.type === "ref" && refTarget(from, inner.ref)
  const name = ref
    ? shortField(ref.def === "main" ? ref.nsid : `${ref.nsid}#${ref.def}`)
    : inner.format
    ? `${inner.type} (${inner.format})`
    : inner.type
  return inner === prop ? name : `${name}[]`
}

/** The schema keywords a property or def can carry that say what it is,
 * rather than constrain it. */
const STRUCTURE = new Set([
  "type",
  "description",
  "ref",
  "items",
  "properties",
  "required",
  "record",
  "key",
  "format", // typeOf names it
  "knownValues", // the reference lists them, each with its token's meaning
  "enum"
])

/** What a property or def allows beyond its type, in words the reference
 * shows: `max 2000 graphemes`, `min 1 items`. Throws on a
 * keyword it does not know, so a lexicon gaining one fails a test rather than
 * dropping off the reference. An array's own limits and its items' are both
 * shown. */
export const constraints = (prop: any): string[] => {
  const out: string[] = []
  const unit = prop.type === "array" ? "items" : "bytes"
  for (const [key, value] of Object.entries<any>(prop)) {
    if (STRUCTURE.has(key)) continue
    switch (key) {
      case "maxGraphemes":
        out.push(`max ${value} graphemes`)
        break
      case "maxLength":
        out.push(`max ${value} ${unit}`)
        break
      case "minLength":
        out.push(`min ${value} ${unit}`)
        break
      case "minimum":
        out.push(`minimum ${value}`)
        break
      default:
        throw new Error(`no reference wording for the ${key} keyword`)
    }
  }
  if (prop.type === "array" && prop.items) out.push(...constraints(prop.items))
  return out
}

/** A property's or def's list of values, closed (enum) or open
 * (knownValues). */
export const valuesOf = (prop: any): string[] | undefined =>
  prop.enum ?? prop.knownValues

export class Lexicons {
  private readonly byId: Map<string, Lexicon>
  private readonly chains = new Map<string, readonly string[]>()
  private readonly names = new Map<string, string>()

  constructor(readonly docs: Lexicon[]) {
    this.byId = new Map(docs.map(d => [d.id, d]))
    // A list's tokens are named by the list, then the value: the place kind
    // procedure#placeKindFloor is the value floor. A token named otherwise
    // throws, rather than showing up whole where its value belongs.
    for (const doc of docs)
      for (const [def, node] of Object.entries(doc.defs)) {
        const lists: [string, any][] = [
          [def, node],
          ...Object.entries<any>(objectOf(node).properties ?? {})
        ]
        for (const [list, prop] of lists)
          for (const token of valuesOf(itemsOf(prop)) ?? []) {
            const name = token.split("#")[1] ?? ""
            if (!name.startsWith(list) || name === list)
              throw new Error(`${token} is not named by its list, ${list}`)
            const value = name.slice(list.length)
            this.names.set(token, value[0].toLowerCase() + value.slice(1))
          }
      }
  }

  /** A listed value by its name, without its token's lexicon and list:
   * `floor` for procedure#placeKindFloor. Anything else as it is. */
  valueName(value: any) {
    return this.names.get(value) ?? value
  }

  /** The place kinds by name, in the order the procedure lexicon lists
   * them. */
  placeKinds(): string[] {
    return this.byId
      .get(`${PLE}.procedure`)!
      .defs.placeKind.enum.map((token: string) => this.valueName(token))
  }

  /** The lexicons that define a record, which a repo can hold. */
  records(): Lexicon[] {
    return this.docs.filter(doc => doc.defs.main?.type === "record")
  }

  /** The def a full key names, such as a token's: `nsid#def`. Throws when
   * there is none. */
  def(key: string, from = key): Def {
    const { nsid, def } = refTarget(from, key)
    const node = this.byId.get(nsid)?.defs[def]
    if (!node) throw new Error(`${from}: no definition ${key}`)
    return { nsid, def, key: defKey(nsid, def), node }
  }

  /** The def a ref node in the lexicon `from` names, or undefined when the
   * node is not a ref. */
  deref(from: string, node: any): Def | undefined {
    return node?.type === "ref" ? this.def(node.ref, from) : undefined
  }

  /** A schema node with its refs followed and a record unwrapped to its
   * object, and the lexicon it ends up in. */
  follow(nsid: string, node: any): { nsid: string; def?: string; node: any } {
    let at: { nsid: string; def?: string; node: any } = { nsid, node }
    for (let to; (to = this.deref(at.nsid, at.node)); )
      at = { nsid: to.nsid, def: to.def, node: objectOf(to.node) }
    return at
  }

  /** Every property of every object in the lexicons, in file order. */
  fields(): Field[] {
    return this.docs.flatMap(doc =>
      Object.entries(doc.defs).flatMap(([def, node]) => {
        const object = objectOf(node)
        return Object.entries<any>(object.properties ?? {}).map(
          ([property, prop]) => ({
            id: `${defKey(doc.id, def)}.${property}`,
            lexicon: doc.id,
            def,
            property,
            type: typeOf(prop, doc.id),
            pointsAt: pointsAt(prop),
            description: describe(prop)
          })
        )
      })
    )
  }

  /** The fields a path into a record of the collection passes through,
   * outermost first; the last is the field it reads. Throws on a path the
   * lexicons do not describe. */
  chain(collection: string, path: Path): readonly string[] {
    const key = [
      collection,
      ...path.map(s => (typeof s === "number" ? "*" : s))
    ].join("/")
    let out = this.chains.get(key)
    if (!out) {
      out = this.resolve(collection, path)
      this.chains.set(key, out)
    }
    return out
  }

  private resolve(collection: string, path: Path): string[] {
    let at = { nsid: collection, def: "main" }
    let node: any = { type: "ref", ref: `${collection}#main` }
    const out: string[] = []
    const fail = (why: string): never => {
      throw new Error(`${collection} ${path.join(".")}: ${why}`)
    }
    for (const seg of path) {
      const to = this.follow(at.nsid, node)
      if (to.def) at = { nsid: to.nsid, def: to.def }
      node = to.node
      if (node.type === "union") fail("unions are not resolved")
      if (node.type === "array") {
        if (typeof seg !== "number") fail(`${seg} indexes an array`)
        node = node.items
      } else if (node.type === "object") {
        const prop = node.properties?.[seg]
        if (!prop) fail(`no property ${seg} in ${at.nsid}#${at.def}`)
        out.push(`${defKey(at.nsid, at.def)}.${seg}`)
        node = prop
      } else fail(`${seg} reads into a ${node.type}`)
    }
    return out
  }
}
