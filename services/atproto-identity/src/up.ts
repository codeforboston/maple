import type { PrivateKey } from "@atcute/crypto"
import type { DidPlcString, PlcState } from "@atcute/did-plc"
import { applyGenesis, applySpec, SafetyError } from "./apply.js"
import { generateKey, importPrivateKey, type GeneratedKey } from "./keys.js"
import { diffState, fetchState } from "./plan.js"
import {
  describe,
  ensureSecret,
  generatePassword,
  readSecret,
  type SecretSource
} from "./secrets.js"
import {
  borrowedRotationKeys,
  updateSpec,
  withBorrowed,
  withSigningKey,
  type IdentitySpec
} from "./spec.js"
import {
  activateAccount,
  checkAccountStatus,
  createAccountWithDid,
  createInviteCode,
  createServiceJwt,
  createSession,
  describeServer,
  getRecommendedDidCredentials,
  hasRepo
} from "./xrpc.js"

export interface UpOptions {
  path: URL
  spec: IdentitySpec
  /** MAPLE's ops key: signs every operation `up` submits. */
  opsKey: PrivateKey
  /** The recovery key's did:key. Needed only while the spec names no rotation keys. */
  recoveryKey?: string
  /** The account's email. Needed only while the PDS has no account. */
  email?: string
  password: SecretSource
  /** Needed only while there is no account and the PDS requires invites. */
  adminPassword?: SecretSource
  /** Resolves to go ahead with genesis; throws to refuse. */
  confirmGenesis: (summary: string) => Promise<void>
  log: (line: string) => void
}

/**
 * True when the document is exactly the spec plus the PDS rotation keys that
 * activation borrows: what an activation interrupted between its operations
 * leaves behind. Anything else that differs from the spec is drift.
 */
export function isInterruptedActivate(
  live: PlcState,
  spec: IdentitySpec,
  borrowed: readonly string[]
): boolean {
  return (
    borrowed.length > 0 &&
    diffState(live, withBorrowed(spec, borrowed)).length === 0
  )
}

/**
 * Take the spec to an active account on its PDS: rotation keys, DID, account,
 * the PDS's signing key in the document, activation. Every step checks the
 * live state first and skips itself when it is already done, so a run that
 * stopped anywhere -- and an account deactivated since -- is finished by
 * running `up` again.
 */
export async function up(o: UpOptions): Promise<string> {
  const { path, opsKey, log } = o
  const opsDidKey = await opsKey.exportPublicKey("did")
  let spec = o.spec

  // 1. Rotation keys, in ADR 0002's order. Written once; changed afterwards
  // only by a reviewed spec change and `apply`. updateSpec validates them.
  if (spec.rotationKeys.length === 0) {
    const recovery = o.recoveryKey
    if (recovery === undefined) {
      throw new SafetyError(
        "the spec names no rotation keys yet: pass --recovery-key <did:key> (keygen, on a " +
          "person's machine)"
      )
    }
    if (recovery === opsDidKey)
      throw new SafetyError("--recovery-key is the ops key: they must differ")
    spec = updateSpec(path, { rotationKeys: [recovery, opsDidKey] })
    log(`rotation keys written to ${path.pathname}: recovery, then ops`)
  } else {
    if (!spec.rotationKeys.includes(opsDidKey)) {
      throw new SafetyError(
        `${opsDidKey} is not one of the spec's rotation keys: sign with the ops key it names`
      )
    }
    if (o.recoveryKey !== undefined && spec.rotationKeys[0] !== o.recoveryKey) {
      throw new SafetyError(
        "--recovery-key is not the spec's first rotation key. Rotating it is a spec change " +
          "and `apply` (see the README), not `up`"
      )
    }
  }

  // 2. Everything the account will need, before the one step that cannot be
  // undone: a run that would fail at createAccount should fail before genesis.
  const pdsUrl = spec.pdsEndpoint
  const { did: audience, inviteCodeRequired } = await describeServer(pdsUrl)
  const accountExists = spec.did !== "" && (await hasRepo(pdsUrl, spec.did))
  let signup:
    | { email: string; inviteCode?: string; password: string }
    | undefined
  if (!accountExists) {
    if (o.email === undefined)
      throw new Error(
        "the PDS has no account for this identity yet: pass --email"
      )
    let inviteCode: string | undefined
    if (inviteCodeRequired) {
      if (o.adminPassword === undefined) {
        throw new Error(
          `${pdsUrl} requires an invite code: pass --admin-password-secret or --admin-password-file`
        )
      }
      inviteCode = await createInviteCode({
        pdsUrl,
        adminPassword: await readSecret(o.adminPassword)
      })
    }
    // Stored before createAccount; see ensureSecret.
    const { value, created } = await ensureSecret(o.password, generatePassword)
    log(
      `${
        created ? "new password stored in" : "reusing the password in"
      } ${describe(o.password)}`
    )
    signup = { email: o.email, inviteCode, password: value }
  }

  // 3. The DID. Its initial signing key exists only in this process: it
  // authorises createAccount and is replaced by the PDS's own right after.
  let signing: GeneratedKey | undefined
  if (spec.did === "") {
    await o.confirmGenesis(
      `mint a new identity on ${spec.plcUrl}\n` +
        `  handle        ${spec.handle}\n` +
        `  pds           ${pdsUrl}\n` +
        `  rotation keys ${spec.rotationKeys.join("\n                ")}\n` +
        `This cannot be undone: running it again would mint a different identity.`
    )
    signing = await generateKey()
    const minted = await applyGenesis(path, spec, opsKey, signing.didKey)
    spec = { ...spec, did: minted.did }
    log(
      `minted ${minted.did}; written to ${path.pathname}\naudit log: ${minted.auditLog}`
    )
  }
  const did = spec.did as DidPlcString

  // 4. The account, created WITH the pre-minted DID, so the PDS never puts its
  // own rotation key in the document (ADR 0002 §1).
  if (signup !== undefined) {
    if (signing === undefined) {
      // A previous run minted the DID and stopped before createAccount; its
      // temporary key went with it. Any rotation key can name a new one.
      signing = await generateKey()
      await applySpec(spec, opsKey, {
        verificationMethods: withSigningKey(signing.didKey)
      })
      log(
        "the DID was minted by an earlier run: a fresh temporary signing key is in the document"
      )
    }
    const account = await createAccountWithDid({
      pdsUrl,
      did,
      handle: spec.handle,
      email: signup.email,
      password: signup.password,
      inviteCode: signup.inviteCode,
      serviceJwt: await createServiceJwt({
        iss: did,
        aud: audience,
        lxm: "com.atproto.server.createAccount",
        key: await importPrivateKey(signing.privateKeyHex)
      })
    })
    if (account.did !== did) {
      throw new SafetyError(
        `the PDS created ${account.did}, not the pre-minted ${did}: it minted its own DID, ` +
          `which means the rotation key it holds is in the document. Do not use this account.`
      )
    }
    log(
      `account created on ${pdsUrl} with the pre-minted did (deactivated, as migration lands)`
    )
  }

  const session = await createSession({
    pdsUrl,
    identifier: spec.handle,
    password: signup?.password ?? (await readSecret(o.password))
  })
  if (session.did !== did) {
    throw new SafetyError(
      `${spec.handle} on ${pdsUrl} is ${session.did}, not ${did}`
    )
  }
  const creds = await getRecommendedDidCredentials({
    pdsUrl,
    accessJwt: session.accessJwt
  })
  const { activated } = await checkAccountStatus({
    pdsUrl,
    accessJwt: session.accessJwt
  })
  const borrowed = borrowedRotationKeys(spec, creds.rotationKeys)
  const signingKey = withSigningKey(creds.signingKey)

  // 5. The document `up` leaves for activation to see: the spec, the PDS's own
  // signing key so the repo's commits verify, and -- only while the account is
  // not active -- the borrowed PDS rotation key. One operation, from the spec
  // or from an activation that stopped halfway; anything else is drift, for a
  // person to read.
  const live = await fetchState(spec)
  if (live === undefined) throw new Error(`${did} is not in ${spec.plcUrl}`)
  if (
    diffState(live, spec).length > 0 &&
    !isInterruptedActivate(live, spec, borrowed)
  ) {
    throw new SafetyError(
      "the document does not match the spec: run plan, then apply or nullify"
    )
  }
  const target = activated ? spec : withBorrowed(spec, borrowed)
  if (
    diffState(live, target).length > 0 ||
    live.verificationMethods.atproto !== creds.signingKey
  ) {
    await applySpec(target, opsKey, { verificationMethods: signingKey })
    log(
      activated
        ? `the document names the spec's keys and the PDS's signing key ${creds.signingKey}`
        : `the document names the PDS's signing key ${creds.signingKey}` +
            (borrowed.length > 0
              ? ` and, for activation, ${borrowed.join(", ")}`
              : "")
    )
  }

  // 6. Activation -- the one place ADR 0002 §1 has to bend.
  //
  // com.atproto.server.activateAccount asserts rotationKeys.includes(the PDS's
  // own rotation key) (account-manager.js -> server/util.js
  // assertValidDocContents). We do not want that key in the document: the VM
  // holds it, and a document listing it lets a compromised box attempt to move
  // the identity. So it is in the document for the length of one call and
  // removed again.
  //
  // That is safe to leave in this shape because the assertion sits on no hot
  // path. Its only two callers are activateAccount itself and
  // checkAccountStatus, which merely REPORTS validDid -- expect that to read
  // false forever afterwards; it is not an error. Nothing in auth, session
  // creation, repo writes or the firehose consults it. The PDS image is pinned
  // in test/live/compose.yml and `yarn test:live` runs `up` in CI, so a future
  // version that moves the check goes red there before it reaches dev.
  if (!activated) {
    await activateAccount({ pdsUrl, accessJwt: session.accessJwt })
    if (borrowed.length > 0) {
      await applySpec(spec, opsKey)
      log("removed the borrowed key again; rotationKeys is back to the spec")
    }
    log(`${did} is active on ${pdsUrl}`)
  }

  // 7. Where it should have ended.
  const final = await fetchState(spec)
  if (final === undefined || diffState(final, spec).length > 0)
    throw new Error("up finished but the document does not match the spec")
  if (final.verificationMethods.atproto !== creds.signingKey)
    throw new Error(
      "up finished but the document does not name the PDS's signing key"
    )
  return did
}
