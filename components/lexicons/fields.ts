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
  description?: string
}

export type Path = (string | number)[]

/** The ple lexicons' namespace. */
export const PLE = "org.mapletestimony.ple"

/** A field id without the ple namespace: `measure#event.date`. */
export const shortField = (id: string) =>
  id.startsWith(`${PLE}.`) ? id.slice(PLE.length + 1) : id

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
  "format" // typeOf names it
])

/** What a property or def allows beyond its type, in words the reference
 * shows: `max 2000 graphemes`, `known values: primary, cosponsor`. Throws on a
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
      case "knownValues":
        out.push(`known values: ${value.join(", ")}`)
        break
      case "enum":
        out.push(`one of: ${value.join(", ")}`)
        break
      default:
        throw new Error(`no reference wording for the ${key} keyword`)
    }
  }
  if (prop.type === "array" && prop.items) out.push(...constraints(prop.items))
  return out
}

export class Lexicons {
  private readonly byId: Map<string, Lexicon>
  private readonly chains = new Map<string, readonly string[]>()

  constructor(readonly docs: Lexicon[]) {
    this.byId = new Map(docs.map(d => [d.id, d]))
  }

  /** The place kinds in the order the procedure lexicon lists them. */
  placeKinds(): string[] {
    return this.byId.get(`${PLE}.procedure`)!.defs.placeKind.enum
  }

  /** The lexicons that define a record, which a repo can hold. */
  records(): Lexicon[] {
    return this.docs.filter(doc => doc.defs.main?.type === "record")
  }

  /** The def a ref node in the lexicon `from` names, or undefined when the
   * node is not a ref. Throws on a ref to a def that does not exist. */
  deref(from: string, node: any): Def | undefined {
    if (node?.type !== "ref") return undefined
    const { nsid, def } = refTarget(from, node.ref)
    const target = this.byId.get(nsid)?.defs[def]
    if (!target) throw new Error(`${from}: no definition ${node.ref}`)
    return { nsid, def, key: defKey(nsid, def), node: target }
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
            description: prop.description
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
      let to
      while ((to = this.deref(at.nsid, node))) {
        at = to
        node = objectOf(to.node)
      }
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
