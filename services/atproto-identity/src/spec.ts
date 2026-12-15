import { existsSync, readFileSync, writeFileSync } from "node:fs"
import type {
  DidKeyString,
  PlcState,
  Service,
  UnsignedOperation
} from "@atcute/did-plc"

/** The document's verification methods; the spec never decides these. */
export type VerificationMethods = PlcState["verificationMethods"]

/**
 * The identity spec: infra/identity/<env>.json, reviewed like code.
 *
 * It holds PUBLIC material only, and only what we decide. The recovery key is
 * held by a person and the ops key lives in Cloud KMS (ADR 0002 §1); this file
 * names them by their did:key and nothing else. `did` is the one field written
 * back by the tool, once, at genesis: the network chooses it. The repo signing
 * key is not here at all -- the PDS chooses it, and every operation carries
 * the document's current one forward.
 */
export interface IdentitySpec {
  /** Empty until genesis. Once set it is permanent: a different DID is a different identity. */
  did: string
  /** The claimed handle, without the at:// prefix. Mutable: handle changes go
   * through a reviewed spec change and `apply`, never the PDS's updateHandle. */
  handle: string
  /** The PDS this identity's repo lives on. Baked into services.atproto_pds. */
  pdsEndpoint: string
  /** The PLC directory to plan and apply against. Never defaulted -- see requirePlcUrl. */
  plcUrl: string
  /** PRIORITY ORDER, recovery key first: an earlier key can nullify a later key's op. */
  rotationKeys: string[]
}

/** The service key and type the atproto network looks for in a DID document. */
export const PDS_SERVICE_ID = "atproto_pds"
export const PDS_SERVICE_TYPE = "AtprotoPersonalDataServer"
/** The verification method key atproto uses for the repo signing key. */
export const SIGNING_KEY_ID = "atproto"

export const specPath = (env: string, repoRoot: URL): URL =>
  new URL(`infra/identity/${env}.json`, repoRoot)

/**
 * Whether a spec is MAPLE's real identity, however it was named: --env prod,
 * --spec with any path to prod.json, or a copy of it. Decided by what the spec
 * claims -- prod's did, or before genesis its handle -- not by which file it is.
 */
export function isProdSpec(spec: IdentitySpec, repoRoot: URL): boolean {
  const path = specPath("prod", repoRoot)
  if (!existsSync(path)) return false
  const prod = readSpec(path)
  return (
    (prod.did !== "" && spec.did === prod.did) || spec.handle === prod.handle
  )
}

/** The repo root, resolved from this file rather than from the cwd. */
export const REPO_ROOT = new URL("../../../", import.meta.url)

const isDidKey = (s: unknown): s is DidKeyString =>
  typeof s === "string" && s.startsWith("did:key:z")

export function parseSpec(json: unknown, source: string): IdentitySpec {
  // Annotated on the binding, not just the arrow: that is what lets TS treat a
  // bad() call as unreachable and narrow the field it was guarding.
  const bad: (msg: string) => never = msg => {
    throw new Error(`${source}: ${msg}`)
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) {
    bad("must be a JSON object")
  }
  const o = json as Record<string, unknown>

  for (const key of ["did", "handle", "pdsEndpoint", "plcUrl"]) {
    if (typeof o[key] !== "string") bad(`${key} must be a string`)
  }
  if (!Array.isArray(o.rotationKeys)) bad("rotationKeys must be an array")
  const rotationKeys = o.rotationKeys as unknown[]
  // Empty is legal only before genesis: a spec is committed and reviewed before
  // the recovery key exists, and `up` writes the keys in. Once a DID exists, an empty list
  // would describe an identity nobody can ever change again.
  if (rotationKeys.length === 0 && o.did !== "") {
    bad("rotationKeys must not be empty for a minted identity")
  }
  rotationKeys.forEach((k, i) => {
    if (!isDidKey(k))
      bad(
        `rotationKeys[${i}] must be a did:key string, got ${JSON.stringify(k)}`
      )
  })
  if (new Set(rotationKeys).size !== rotationKeys.length)
    bad("rotationKeys contains duplicates")

  if ("verificationMethods" in o) {
    bad(
      "verificationMethods is not part of the spec: the PDS chooses the signing key, and " +
        "`up` keeps the document's in step with it"
    )
  }

  const handle = o.handle as string
  if (handle === "") bad("handle must not be empty")
  if (handle.startsWith("at://"))
    bad("handle must not carry the at:// prefix -- it is added for you")

  const pdsEndpoint = o.pdsEndpoint as string
  if (!/^https?:\/\//.test(pdsEndpoint))
    bad("pdsEndpoint must be an http(s) URL")

  const did = o.did as string
  if (did !== "" && !did.startsWith("did:plc:"))
    bad("did must be empty or a did:plc string")

  return {
    did,
    handle,
    pdsEndpoint,
    plcUrl: o.plcUrl as string,
    rotationKeys: rotationKeys as string[]
  }
}

export const readSpec = (path: URL): IdentitySpec =>
  parseSpec(JSON.parse(readFileSync(path, "utf8")), path.pathname)

/**
 * Rewrite one field of the spec on disk, preserving the rest byte for byte
 * where JSON.stringify allows. Only ever called with values the network chose.
 */
export function updateSpec(
  path: URL,
  patch: Partial<IdentitySpec>
): IdentitySpec {
  const current = JSON.parse(readFileSync(path, "utf8")) as Record<
    string,
    unknown
  >
  const merged = { ...current, ...patch }
  const next = parseSpec(merged, path.pathname)
  writeFileSync(path, JSON.stringify(merged, null, 2) + "\n")
  return next
}

/**
 * A PLC URL is always explicit. Defaulting to plc.directory would mean a typo
 * in the spec silently retargets an irreversible operation at the public
 * network, so an empty value is an error rather than a fallback.
 */
export function requirePlcUrl(spec: IdentitySpec): string {
  if (spec.plcUrl === "") {
    throw new Error(
      "spec.plcUrl is empty: it must name a PLC directory explicitly"
    )
  }
  if (!/^https?:\/\//.test(spec.plcUrl)) {
    throw new Error(
      `spec.plcUrl must be an http(s) URL, got ${JSON.stringify(spec.plcUrl)}`
    )
  }
  return spec.plcUrl.replace(/\/+$/, "")
}

/**
 * The fields the spec owns, in the shape PlcClient.getState() returns, so
 * `plan` is a diff of two values of one type rather than a translation.
 */
export function specToState(
  spec: IdentitySpec
): Omit<PlcState, "did" | "verificationMethods"> {
  const services: Record<string, Service> = {
    [PDS_SERVICE_ID]: { type: PDS_SERVICE_TYPE, endpoint: spec.pdsEndpoint }
  }
  return {
    rotationKeys: spec.rotationKeys as DidKeyString[],
    alsoKnownAs: [`at://${spec.handle}`],
    services
  }
}

/** Verification methods naming exactly one repo signing key. */
export const withSigningKey = (didKey: string): VerificationMethods => ({
  [SIGNING_KEY_ID]: didKey as DidKeyString
})

/**
 * The unsigned operation that makes the document match the spec. The caller
 * says which verification methods it carries: the spec does not own them.
 */
export function specToOperation(
  spec: IdentitySpec,
  prev: string | null,
  verificationMethods: VerificationMethods
): UnsignedOperation {
  const state = specToState(spec)
  return {
    type: "plc_operation",
    prev,
    alsoKnownAs: state.alsoKnownAs,
    rotationKeys: state.rotationKeys,
    verificationMethods,
    services: state.services
  }
}

/**
 * The rotation keys the PDS insists on that the spec does not list.
 *
 * activateAccount asserts its own rotation key is present; `up` adds
 * exactly these for the length of that one call and removes them again, so the
 * document spends no longer than one operation naming a key the VM holds
 * (ADR 0002 §1).
 */
export const borrowedRotationKeys = (
  spec: IdentitySpec,
  recommended: readonly string[]
): string[] => recommended.filter(key => !spec.rotationKeys.includes(key))

/** The spec as activation needs it for one call: its keys, then the borrowed ones. */
export const withBorrowed = (
  spec: IdentitySpec,
  borrowed: readonly string[]
): IdentitySpec => ({
  ...spec,
  rotationKeys: [...spec.rotationKeys, ...borrowed]
})
