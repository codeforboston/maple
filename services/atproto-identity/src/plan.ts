import { PlcClientError, type PlcState } from "@atcute/did-plc"
import { clientFor } from "./plc.js"
import { specToState, type IdentitySpec } from "./spec.js"

export interface Change {
  field: string
  live: string
  spec: string
}

export type PlanResult =
  | { status: "unminted"; changes: [] }
  | { status: "absent"; changes: [] }
  | { status: "clean"; changes: [] }
  | { status: "drift"; changes: Change[] }

const show = (v: unknown): string =>
  v === undefined ? "(unset)" : JSON.stringify(v)

/**
 * Compare only the fields the spec owns: not the DID, and not the signing key,
 * which belongs to the PDS.
 */
export function diffState(live: PlcState, spec: IdentitySpec): Change[] {
  const want = specToState(spec)
  const changes: Change[] = []

  const push = (field: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(b))
      changes.push({ field, live: show(a), spec: show(b) })
  }

  push("rotationKeys", live.rotationKeys, want.rotationKeys)
  push("alsoKnownAs", live.alsoKnownAs, want.alsoKnownAs)

  const keys = new Set([
    ...Object.keys(live.services),
    ...Object.keys(want.services)
  ])
  for (const k of [...keys].sort()) {
    push(`services.${k}`, live.services[k], want.services[k])
  }

  return changes
}

/** The live document, or undefined if the directory does not know the DID. */
export async function fetchState(
  spec: IdentitySpec
): Promise<PlcState | undefined> {
  try {
    return await clientFor(spec).getState(spec.did as PlcState["did"])
  } catch (err) {
    // By status, not wording: did-method-plc says "DID not registered".
    if (err instanceof PlcClientError && err.status === 404) return undefined
    throw err
  }
}

export async function plan(spec: IdentitySpec): Promise<PlanResult> {
  if (spec.did === "") return { status: "unminted", changes: [] }
  const live = await fetchState(spec)
  if (live === undefined) return { status: "absent", changes: [] }
  const changes = diffState(live, spec)
  return changes.length === 0
    ? { status: "clean", changes: [] }
    : { status: "drift", changes }
}

export function formatPlan(spec: IdentitySpec, result: PlanResult): string {
  const head = `${spec.did || "(no did yet)"} @ ${spec.plcUrl}`
  switch (result.status) {
    case "unminted":
      return `${head}\n  the spec has no did: this identity has not been minted (run up)`
    case "absent":
      return `${head}\n  the directory does not know this did`
    case "clean":
      return `${head}\n  no changes: the document matches the spec`
    case "drift": {
      const lines = result.changes.map(
        c => `  ${c.field}\n    live: ${c.live}\n    spec: ${c.spec}`
      )
      return `${head}\n${lines.join("\n")}`
    }
  }
}

/** Non-zero for anything a human still has to act on. Only "clean" is green. */
export const exitCodeFor = (result: PlanResult): number =>
  result.status === "clean" ? 0 : 1
