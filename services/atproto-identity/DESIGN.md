# atproto-identity: design

Operational use is [README.md](README.md). The decision this implements is
[ADR 0002](../../docs/adr/0002-atproto-identity-key-custody.md). This file is the reasoning in
between: why the tool exists in this shape, and the two upstream behaviours that shaped it.

## Why not Terraform

MAPLE's DID wants exactly what Terraform gives infrastructure — a reviewed desired state, a diff
before you touch anything, an audited apply — and none of the machinery. There is no PLC
provider, and writing one would be a poor trade: a DID is a create-exactly-once resource whose
"recreate" is not a recreate at all but a different identity, which is the one operation a
Terraform-shaped tool makes easy to do by accident.

So the shape is borrowed and the engine is not. `infra/identity/<env>.json` is the desired state,
`plan` is the diff, `apply` is the human-run change. `plan` is keyless on purpose: it reads the
public directory and needs no signing material, so it is safe to run anywhere, in CI and on a
schedule, which is what makes it a drift alarm as well as a pre-flight.

## Why the spec holds only what we decide

A spec that also records what the network chose turns every run into a change to commit, and
every change made elsewhere into drift. So it holds the handle, the PDS endpoint and the rotation
keys: the fields that decide who controls the identity. The DID is the one exception, written
back once at genesis, because it never changes and everything else reads it from here.

The repo signing key is not in it. The PDS generates it and may rotate it, and any rotation key
can replace it, so it is operational rather than custodial (ADR 0002). Every operation carries
the document's current signing key forward: `apply` from the live document, `nullify` from the
operation it forks from. `plan` does not compare it.

## Why `up` is one resumable command

Standing up an identity is a fixed order of steps, each of which can fail on someone else's
server. `up` checks the live state before each one and skips it if it is done, the same way
`apply` reconciles rather than replays: a run that stops anywhere is finished by running it
again, and a deactivated account is reactivated by the same command. Everything the account will
need, the invite and the password included, is in hand before genesis, so the irreversible step
is not followed by a failure that could have been seen first.

Genesis must name a signing key, and `createAccount` for a DID the PDS did not mint must be
authorised by it. That key exists only in the `up` process: it is generated there, used once and
replaced by the PDS's own. If a run stops between genesis and `createAccount`, the next one
cannot reach the old key, so it names a fresh one with the ops key, as any rotation key may.

## Why activation makes three PLC operations

`com.atproto.server.activateAccount` asserts that the PDS's **own** rotation key is in
`rotationKeys` (`account-manager.js` → `api/com/atproto/server/util.js`, `assertValidDocContents`).
That key lives on the VM. A document naming it lets a compromised box attempt to move the
identity — the single outcome ADR 0002's first Decision key exists to prevent.

So `up` borrows it: apply the spec plus the PDS's key (with the PDS's signing key, in the same
operation), call `activateAccount`, apply the spec again. The document names a VM-held key for
the length of one call and ends exactly where the spec says. A run that stops in between leaves
the spec plus that key, which the next `up` recognises and carries on from; any other difference
from the spec stops it.

That is safe to leave in this shape because the assertion sits on **no hot path**. Its only two
callers are `activateAccount` itself and `checkAccountStatus`, which merely _reports_ `validDid`.
Nothing in auth, session creation, repo writes or the firehose consults it.

Three consequences, all of which will otherwise surprise someone:

- **`checkAccountStatus` reports `validDid: false` from then on.** Expected, not an error.
- **Re-activation needs the borrow again.** A deliberate `deactivateAccount`, or rebuilding the
  account from scratch, means re-running `up`. Skipped, it fails loudly:
  `Server rotation key not included in PLC DID data`. A disk restore does not need it, because
  the activated flag lives in the account database on the snapshotted disk.
- **The PDS's `updateHandle` will not work for this account**, since it would sign with a key
  that is not in the list. Intended: handle changes go through a reviewed spec change and
  `apply`, which is the whole point of having a spec.

A future PDS version that moved that check onto a hot path would break the sequence, which is why
the PDS image this tool is exercised against is pinned, and why `test:live` runs the full
sequence against that version in CI rather than leaving it written down.

## Why the account password never touches a shell

The account's password is what the publisher logs in with to write every MAPLE record, so whoever
holds it can write as MAPLE. `up` generates it and adds it straight to Secret Manager, then
reads it back from there to log in: it is never a flag value or an environment variable, so it
never lands in shell history or a process list, and no person ever needs to see it. It is stored
before `createAccount` is called, so a run that dies after the PDS accepts the account still
leaves the password the account has; a re-run reuses it.

## Why the dependency tree is small

`@atcute/did-plc` and `@atcute/crypto`, pinned exact, and the XRPC calls hand-rolled rather than
pulling in `@atproto/api`. This process holds a rotation key in memory, so everything it imports
is inside the custody boundary ADR 0002 draws. A convenience dependency here is a supply-chain
path to the key that can move MAPLE's identity.
