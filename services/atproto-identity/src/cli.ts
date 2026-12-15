import { createInterface } from "node:readline/promises"
import { applyNullify, applySpec, SafetyError } from "./apply.js"
import {
  generateKey,
  loadPrivateKey,
  writePrivateKeyFile,
  type KeySource
} from "./keys.js"
import { exitCodeFor, formatPlan, plan } from "./plan.js"
import type { SecretSource } from "./secrets.js"
import {
  isProdSpec,
  readSpec,
  REPO_ROOT,
  specPath,
  type IdentitySpec
} from "./spec.js"
import { up } from "./up.js"

const USAGE = `identity <command> [options]

  up                    take the spec to an active account on its PDS: rotation keys, the DID,
                        the account, the PDS's signing key, activation. Resumable; re-run it
                        after any failure or deactivation. Asks before minting the DID.
  plan                  diff the live PLC document against the spec. Keyless; non-zero on drift.
  apply                 reconcile the live document to the spec, signed with a rotation key.
  nullify               undo a later key's operation with a higher-priority key (72h window).
  keygen                generate a secp256k1 keypair. Prints the did:key; writes the private half.
  pubkey                print the did:key of an existing private key. Never prints the key.

Spec selection (all commands but keygen):
  --env <dev|prod>      use infra/identity/<env>.json
  --spec <path>         use an explicit spec file (the live test does this)

Signing key (up, apply, nullify, pubkey):
  --kms <resource>      sign with a Cloud KMS key (MAPLE's ops key; terraform's
                        identity_ops_key output, optionally /cryptoKeyVersions/N)
  --key-file <path>     read the private key from a file (hex or multikey)
  --key-secret <id>     read it from Secret Manager, with --project

Account password (up creates it while the account does not exist):
  --password-secret <id>        Secret Manager secret, with --project
  --password-file <path>        a file, mode 0600 (the live test does this)

PDS admin password (up, while there is no account and the PDS requires invites):
  --admin-password-secret <id>  Secret Manager secret, with --project
  --admin-password-file <path>

up:
  --recovery-key <did:key>      the recovery key's public half, while the spec names no keys
  --email <address>             the account's email, while there is no account
  --yes                         mint without asking (scripts); never implies --yes-really-prod

Other:
  --i-mean-it           allow an operation that removes the recovery key
  --project <id>        GCP project for the --*-secret flags
  --yes-really-prod     required for any write to the prod spec, however it is named
`

type Args = { command: string; flags: Map<string, string>; bools: Set<string> }

function parseArgs(argv: string[]): Args {
  const [command = "", ...rest] = argv
  const flags = new Map<string, string>()
  const bools = new Set<string>()
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!
    if (!arg.startsWith("--")) throw new Error(`unexpected argument: ${arg}`)
    const name = arg.slice(2)
    const next = rest[i + 1]
    if (next === undefined || next.startsWith("--")) {
      bools.add(name)
    } else {
      flags.set(name, next)
      i++
    }
  }
  return { command, flags, bools }
}

function resolveSpec(args: Args): {
  path: URL
  spec: IdentitySpec
  prod: boolean
} {
  const explicit = args.flags.get("spec")
  const env = args.flags.get("env")
  if (explicit !== undefined && env !== undefined) {
    throw new Error("pass --env or --spec, not both")
  }
  if (explicit === undefined && env === undefined) {
    throw new Error("no spec selected: pass --env <dev|prod> or --spec <path>")
  }
  const path =
    explicit !== undefined
      ? new URL(explicit, `file://${process.cwd()}/`)
      : specPath(env!, REPO_ROOT)
  const spec = readSpec(path)
  return { path, spec, prod: isProdSpec(spec, REPO_ROOT) }
}

function resolveKeySource(args: Args): KeySource {
  const kms = args.flags.get("kms")
  const other = args.flags.has("key-file") || args.flags.has("key-secret")
  if (kms !== undefined && other) {
    throw new Error("pass exactly one of --kms, --key-file or --key-secret")
  }
  if (kms !== undefined) return { kind: "kms", resource: kms }
  if (!other) {
    throw new Error(
      "no signing key: pass --kms <resource>, --key-file <path> or --key-secret <id> --project <id>"
    )
  }
  return resolveSecretSource(args, "key")
}

/**
 * Private material from `--<name>-secret` (Secret Manager) or `--<name>-file`.
 * Never from a flag value or the environment: either would leave it in shell
 * history or a process list.
 */
function resolveSecretSource(args: Args, name: string): SecretSource {
  const file = args.flags.get(`${name}-file`)
  const secret = args.flags.get(`${name}-secret`)
  if (file !== undefined && secret !== undefined) {
    throw new Error(`pass --${name}-secret or --${name}-file, not both`)
  }
  if (file !== undefined) return { kind: "file", path: file }
  if (secret !== undefined) {
    const project = args.flags.get("project")
    if (project === undefined)
      throw new Error(`--${name}-secret needs --project`)
    return { kind: "secret", secretId: secret, project }
  }
  throw new Error(
    `pass --${name}-secret <id> --project <id>, or --${name}-file <path>`
  )
}

/** As resolveSecretSource, for a source a command needs only sometimes. */
function optionalSecretSource(
  args: Args,
  name: string
): SecretSource | undefined {
  return args.flags.has(`${name}-file`) || args.flags.has(`${name}-secret`)
    ? resolveSecretSource(args, name)
    : undefined
}

/**
 * Genesis is the one step that cannot be undone, so it is shown and asked
 * about. --yes answers for a script; it never stands in for --yes-really-prod.
 */
async function confirmGenesis(args: Args, summary: string): Promise<void> {
  process.stderr.write(`${summary}\n`)
  if (args.bools.has("yes")) return
  if (!process.stdin.isTTY) {
    throw new SafetyError(
      "genesis needs a yes: run on a terminal, or pass --yes"
    )
  }
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  const answer = await rl.question("Mint it? [y/N] ")
  rl.close()
  if (answer.trim().toLowerCase() !== "y") throw new SafetyError("not minted")
}

/**
 * Applying to prod is a two-key, one-organisation decision (ADR 0002 §2), so it
 * never happens because someone had the wrong shell history.
 */
function confirmProd(args: Args, prod: boolean, action: string): void {
  if (!prod) return
  if (!args.bools.has("yes-really-prod")) {
    throw new SafetyError(
      `${action} against prod is a change to MAPLE's real identity. Re-run with --yes-really-prod ` +
        `once the spec change is reviewed and the recovery-key holders know.`
    )
  }
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2))

  switch (args.command) {
    case "":
    case "help":
    case "--help":
      process.stdout.write(USAGE)
      return 0

    case "keygen": {
      const { didKey, privateKeyHex } = await generateKey()
      const out = args.flags.get("out")
      if (out !== undefined) {
        writePrivateKeyFile(out, privateKeyHex)
        process.stdout.write(`${didKey}\n`)
        process.stderr.write(`private key written to ${out} (mode 0600)\n`)
      } else {
        // Only ever to stdout, only when explicitly asked for, never logged.
        process.stdout.write(`${didKey}\n${privateKeyHex}\n`)
      }
      return 0
    }

    case "pubkey": {
      // The did:key for a private key, without ever printing the key itself.
      // Used by infra/atproto/identity-check.sh to name the PDS's rotation key
      // when asserting it is absent from the document.
      const key = await loadPrivateKey(resolveKeySource(args))
      process.stdout.write(`${await key.exportPublicKey("did")}\n`)
      return 0
    }

    case "plan": {
      const { spec } = resolveSpec(args)
      const result = await plan(spec)
      process.stdout.write(formatPlan(spec, result) + "\n")
      return exitCodeFor(result)
    }

    case "apply": {
      const { spec, prod } = resolveSpec(args)
      confirmProd(args, prod, "apply")
      const key = await loadPrivateKey(resolveKeySource(args))
      const applied = await applySpec(spec, key, {
        iMeanIt: args.bools.has("i-mean-it")
      })
      process.stderr.write(
        `applied to ${applied.did}\naudit log: ${applied.auditLog}\n`
      )
      return 0
    }

    case "nullify": {
      const { spec, prod } = resolveSpec(args)
      confirmProd(args, prod, "nullify")
      const source = resolveKeySource(args)
      const key = await loadPrivateKey(source)
      const keyDid = await key.exportPublicKey("did")
      const applied = await applyNullify(spec, key, keyDid)
      process.stderr.write(
        `nullified with ${keyDid}\naudit log: ${applied.auditLog}\n`
      )
      return 0
    }

    case "up": {
      const { path, spec, prod } = resolveSpec(args)
      confirmProd(args, prod, "up")
      const opsKey = await loadPrivateKey(resolveKeySource(args))
      let changed = false
      const did = await up({
        path,
        spec,
        opsKey,
        recoveryKey: args.flags.get("recovery-key"),
        email: args.flags.get("email"),
        password: resolveSecretSource(args, "password"),
        adminPassword: optionalSecretSource(args, "admin-password"),
        confirmGenesis: summary => confirmGenesis(args, summary),
        log: line => {
          changed = true
          process.stderr.write(`${line}\n`)
        }
      })
      process.stdout.write(`${did}\n`)
      process.stderr.write(
        changed
          ? `${did} is up. Commit ${path.pathname} and merge it; the next infra/gcp apply ` +
              `publishes the handle.\n`
          : `${did} was already up: nothing to do.\n`
      )
      return 0
    }

    default:
      process.stderr.write(`unknown command: ${args.command}\n\n${USAGE}`)
      return 2
  }
}

main().then(
  code => {
    process.exitCode = code
  },
  (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err)
    process.stderr.write(
      `${err instanceof SafetyError ? "refused" : "error"}: ${msg}\n`
    )
    process.exitCode = 1
  }
)
