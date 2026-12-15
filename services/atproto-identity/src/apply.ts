import type { PrivateKey } from "@atcute/crypto"
import { normalizeOp, PlcClientError } from "@atcute/did-plc"
import type { DidKeyString, DidPlcString, Operation } from "@atcute/did-plc"
import { diffState, fetchState } from "./plan.js"
import {
  auditLogUrl,
  clientFor,
  disputesFor,
  genesisOperation,
  readLog,
  submit,
  tipCid
} from "./plc.js"
import {
  specToOperation,
  updateSpec,
  type IdentitySpec,
  type VerificationMethods
} from "./spec.js"

export class SafetyError extends Error {
  override readonly name = "SafetyError"
}

/**
 * The rails that stand between a reviewed spec and an identity that cannot be
 * recovered. Each one guards a mistake that is silent at apply time and
 * permanent afterwards; --i-mean-it is deliberately ugly to type.
 */
export function assertSafeRotationKeys(
  liveKeys: readonly string[],
  specKeys: readonly string[],
  iMeanIt: boolean
): void {
  if (specKeys.length === 0) {
    throw new SafetyError(
      "this operation would leave rotationKeys empty: the identity would be lost forever"
    )
  }
  if (liveKeys.length === 0) return

  // One rule: the live first key stays first. A key can only nullify the
  // operations of keys listed after it, so a recovery key that is dropped,
  // replaced along with everything else, or merely moved down is equally lost.
  const recovery = liveKeys[0]!
  if (iMeanIt || specKeys[0] === recovery) return
  const reason = liveKeys.every(k => !specKeys.includes(k))
    ? `replaces every existing rotation key at once, so no current key could nullify it afterwards`
    : !specKeys.includes(recovery)
    ? `removes the FIRST rotation key (${recovery}), the one that can nullify everything the ` +
      `ops key does. That is the recovery key in ADR 0002 §1`
    : `keeps the recovery key (${recovery}) but it is no longer first, so it could not ` +
      `nullify what ${specKeys[0]} signs`
  throw new SafetyError(
    `this operation ${reason}. Pass --i-mean-it if that is the intent.`
  )
}

export interface ApplyOptions {
  iMeanIt?: boolean
  /** The signing key the document should name; by default the live one, carried forward. */
  verificationMethods?: VerificationMethods
}

export interface Applied {
  did: DidPlcString
  op: Operation
  auditLog: string
}

/**
 * Genesis. The DID falls out of the signed operation, so this is the one step
 * that cannot be retried into the same result: a second run mints a second
 * identity. Refusing when the spec already names a DID is what makes re-running
 * `up` (or a nervous operator) safe. `signingDidKey` is the initial repo
 * signing key: genesis must name one, and createAccount for a DID the PDS did
 * not mint must be authorised by it.
 */
export async function applyGenesis(
  path: URL,
  spec: IdentitySpec,
  key: PrivateKey,
  signingDidKey: string
): Promise<Applied> {
  if (spec.did !== "") {
    throw new SafetyError(
      `the spec already names ${spec.did}. Genesis mints a NEW identity; it does not re-mint an ` +
        `existing one. Clear the did only if you mean to abandon that identity.`
    )
  }
  if (spec.rotationKeys.length === 0) {
    throw new SafetyError(
      "the spec has no rotationKeys. A genesis operation with an empty list mints an identity " +
        "nobody can ever change: put the recovery key first, then the ops key (ADR 0002 §1)."
    )
  }
  const { did, op } = await genesisOperation(spec, key, signingDidKey)
  try {
    await clientFor(spec).submitOperation(did, op)
  } catch (err) {
    // A reply is a refusal; no reply is not. The did is known before
    // submitting, so ask: if the directory has it, record it, or the next run
    // mints another.
    if (err instanceof PlcClientError) throw err
    const check = `Check ${auditLogUrl(spec, did)} before running up again.`
    let seen
    try {
      seen = await fetchState({ ...spec, did })
    } catch (lookupErr) {
      throw new Error(
        `genesis of ${did} got no reply, and checking for it failed too. ${check}`,
        { cause: new AggregateError([err, lookupErr]) }
      )
    }
    if (seen === undefined) {
      throw new Error(
        `genesis of ${did} got no reply, and ${spec.plcUrl} does not have it. ${check}`,
        { cause: err }
      )
    }
  }
  updateSpec(path, { did })
  return { did, op, auditLog: auditLogUrl(spec, did) }
}

/**
 * Reconcile the live document to the spec, signing with a rotation key. The
 * document's signing key is carried forward unless `verificationMethods`
 * names another: it belongs to the PDS, not the spec.
 */
export async function applySpec(
  spec: IdentitySpec,
  key: PrivateKey,
  opts: ApplyOptions = {}
): Promise<Applied> {
  if (spec.did === "") {
    throw new SafetyError("the spec has no did: run up first")
  }
  const did = spec.did as DidPlcString
  const live = await fetchState(spec)
  if (live === undefined) {
    throw new SafetyError(
      `${did} is not in this directory: apply cannot create it, up can`
    )
  }
  const verificationMethods =
    opts.verificationMethods ?? live.verificationMethods
  if (
    diffState(live, spec).length === 0 &&
    JSON.stringify(verificationMethods) ===
      JSON.stringify(live.verificationMethods)
  ) {
    throw new SafetyError(
      "nothing to apply: the document already matches the spec"
    )
  }
  assertSafeRotationKeys(
    live.rotationKeys,
    spec.rotationKeys,
    opts.iMeanIt === true
  )

  const client = clientFor(spec)
  const op = await submit(
    client,
    did,
    specToOperation(spec, await tipCid(client, did), verificationMethods),
    key
  )
  return { did, op, auditLog: auditLogUrl(spec, did) }
}

/**
 * Nullify an operation with a higher-priority key. `prev` points at the
 * operation BEFORE the disputed one, which is what makes the directory treat
 * the fork as an override rather than a normal append; the 72-hour window is
 * enforced by the directory itself.
 */
export async function applyNullify(
  spec: IdentitySpec,
  key: PrivateKey,
  keyDid: string
): Promise<Applied> {
  if (spec.did === "") throw new SafetyError("the spec has no did")
  const did = spec.did as DidPlcString
  const client = clientFor(spec)

  const { canonical } = await readLog(client, did)
  const candidates = disputesFor(canonical, keyDid as DidKeyString)
  if (candidates.length === 0) {
    throw new SafetyError(
      `${keyDid} has nothing it can nullify: either it does not outrank the signer of any recent ` +
        `operation, or the 72-hour dispute window has closed on all of them`
    )
  }
  // The EARLIEST disputable operation, which discards everything after it --
  // deliberately the widest blast radius available. An attacker who signed one
  // operation may have signed several, and forking from the earliest point this
  // key outranks removes all of them at once. Nothing legitimate is lost by
  // that: the operation we submit is the whole spec, so every intended field is
  // restored in the same step. The signing key is the one the document had
  // before the disputed operation, since a key set after it is the attacker's
  // as far as this operation can tell; `up` re-adopts the PDS's own afterwards.
  const target = candidates[0]!
  const op = await submit(
    client,
    did,
    specToOperation(
      spec,
      target.base.cid,
      normalizeOp(target.base.operation).verificationMethods
    ),
    key
  )
  return { did, op, auditLog: auditLogUrl(spec, did) }
}
