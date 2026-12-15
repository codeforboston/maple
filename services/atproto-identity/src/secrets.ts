import { execFile, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { promisify } from "node:util"

const exec = promisify(execFile)

/**
 * Where private material lives when it is bytes somewhere: MAPLE's account
 * password, the PDS's admin password, and a rotation key that is not in Cloud
 * KMS. In dev and prod that is Secret Manager, through gcloud rather than a
 * GCP SDK (keys.ts says why); the file source exists for the live test, whose
 * stack is per-run scratch.
 */
export type SecretSource =
  | { kind: "file"; path: string }
  | { kind: "secret"; secretId: string; project: string }

async function access(source: SecretSource): Promise<string> {
  if (source.kind === "file") return readFileSync(source.path, "utf8").trim()
  const { stdout } = await exec("gcloud", [
    "secrets",
    "versions",
    "access",
    "latest",
    `--secret=${source.secretId}`,
    `--project=${source.project}`
  ])
  return stdout.trim()
}

/** The value, or undefined if nothing has been stored yet. */
async function lookup(source: SecretSource): Promise<string | undefined> {
  if (source.kind === "file") {
    if (!existsSync(source.path)) return undefined
    const value = await access(source)
    return value === "" ? undefined : value
  }
  // Listing first, and failing on a failed list, is what stops an expired
  // login from reading as "no version yet" and minting a second password
  // over the one the account already has (infra/gcp/scripts/secrets.sh does
  // the same).
  const { stdout: versions } = await exec("gcloud", [
    "secrets",
    "versions",
    "list",
    source.secretId,
    `--project=${source.project}`,
    "--filter=state=enabled",
    "--format=value(name)",
    "--limit=1"
  ])
  return versions.trim() === "" ? undefined : access(source)
}

/** The stored value. Fails, as gcloud or the filesystem does, if there is none. */
export async function readSecret(source: SecretSource): Promise<string> {
  const value = await access(source)
  if (value === "") throw new Error(`${describe(source)} holds nothing`)
  return value
}

/**
 * The stored value, or a new one, generated, stored and returned. A re-run
 * after a failure part-way reuses what the first run stored, so an account is
 * never left behind a password nobody has.
 */
export async function ensureSecret(
  source: SecretSource,
  generate: () => string
): Promise<{ value: string; created: boolean }> {
  const existing = await lookup(source)
  if (existing !== undefined) return { value: existing, created: false }
  const value = generate()
  await store(source, value)
  return { value, created: true }
}

/** 32 random bytes, base64url: no character a shell or a form mangles. */
export const generatePassword = (): string =>
  randomBytes(32).toString("base64url")

/**
 * Private material on disk, readable only by its owner. The mode is set again
 * after writing because open() applies it only to a file it creates.
 */
export function writeOwnerOnly(path: string, value: string): void {
  writeFileSync(path, value + "\n", { mode: 0o600 })
  chmodSync(path, 0o600)
}

/** Written on stdin, never as an argument, so it never shows in a process list. */
async function store(source: SecretSource, value: string): Promise<void> {
  if (source.kind === "file") {
    writeOwnerOnly(source.path, value)
    return
  }
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      "gcloud",
      [
        "secrets",
        "versions",
        "add",
        source.secretId,
        `--project=${source.project}`,
        "--data-file=-"
      ],
      { stdio: ["pipe", "ignore", "inherit"] }
    )
    child.on("error", reject)
    child.on("close", code =>
      code === 0
        ? resolve()
        : reject(new Error(`could not add a version to ${describe(source)}`))
    )
    child.stdin.end(value)
  })
}

export function describe(source: SecretSource): string {
  return source.kind === "file"
    ? source.path
    : `secret ${source.secretId} in ${source.project}`
}
