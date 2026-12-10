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

const typeOf = (prop: any): string => {
  const items = prop.type === "array" ? prop.items : undefined
  const inner = items ?? prop
  const name =
    inner.type === "ref"
      ? shortField(inner.ref)
      : inner.format
      ? `${inner.type} (${inner.format})`
      : inner.type
  return items ? `${name}[]` : name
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

  /** Every property of every object in the lexicons, in file order. */
  fields(): Field[] {
    return this.docs.flatMap(doc =>
      Object.entries(doc.defs).flatMap(([def, node]) => {
        const object = node.type === "record" ? node.record : node
        return Object.entries<any>(object.properties ?? {}).map(
          ([property, prop]) => ({
            id: `${doc.id}#${def}.${property}`,
            lexicon: doc.id,
            def,
            property,
            type: typeOf(prop),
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
      while (node.type === "ref") {
        const [nsid, def = "main"] = node.ref.startsWith("#")
          ? [at.nsid, node.ref.slice(1)]
          : node.ref.split("#")
        const target = this.byId.get(nsid)?.defs[def]
        if (!target) fail(`no definition ${node.ref}`)
        at = { nsid, def }
        node = target.type === "record" ? target.record : target
      }
      if (node.type === "union") fail("unions are not resolved")
      if (node.type === "array") {
        if (typeof seg !== "number") fail(`${seg} indexes an array`)
        node = node.items
      } else if (node.type === "object") {
        const prop = node.properties?.[seg]
        if (!prop) fail(`no property ${seg} in ${at.nsid}#${at.def}`)
        out.push(`${at.nsid}#${at.def}.${seg}`)
        node = prop
      } else fail(`${seg} reads into a ${node.type}`)
    }
    return out
  }
}
