# atproto-identity

Terraform semantics for MAPLE's `did:plc`, without Terraform: a reviewed spec per environment, a
keyless `plan` that diffs it against the live PLC directory, and an `apply` a person runs. Why it
is shaped this way: [DESIGN.md](DESIGN.md). Custody: [ADR 0002](../../docs/adr/0002-atproto-identity-key-custody.md).

## The spec

`infra/identity/<env>.json`, **public material only, and only what we decide**:

```json
{
  "did": "",
  "handle": "maple.pds-dev.mapletestimony.org",
  "pdsEndpoint": "https://pds-dev.mapletestimony.org",
  "plcUrl": "https://plc.directory",
  "rotationKeys": ["did:key:z…recovery", "did:key:z…ops"]
}
```

`rotationKeys` is in **priority order**: an earlier key nullifies what a later one signed, within
72 hours. First the recovery key, held by a person and never on a server; second the ops key,
HSM-backed in Cloud KMS (`infra/gcp/kms.tf`), which only `identity_signers` may sign with. `did`
is written back once, at genesis. The repo signing key is the PDS's and is not in the spec.

## Commands

From this directory, on Node 22.15+, after `yarn install` here (the root install does not cover
it) and `gcloud auth login` as someone in `identity_signers`:

    OPS=projects/digital-testimony-dev/locations/us-central1/keyRings/atproto/cryptoKeys/identity-ops
    yarn plan  --env dev             # keyless. non-zero on drift. safe to run anywhere
    yarn apply --env dev --kms $OPS  # a reviewed spec change
    yarn up --env dev --kms $OPS --email <address> --recovery-key <did:key> --project \
      digital-testimony-dev --password-secret ATP_PDS_PASSWORD --admin-password-secret \
      atproto-pds-admin-password    # rotation keys, DID, account, signing key, activation

## Standing up an identity

1. `yarn keygen` on the recovery-key holder's own machine: the private half goes to their
   password manager, never to a server; the `did:key` goes to `up`.
2. `infra/gcp/scripts/bootstrap.sh dev`, then `terraform apply` as a project owner
   ([infra/gcp](../../infra/gcp/README.md)): the ops key, `ATP_PDS_PASSWORD`, and grants for
   `identity_signers` on the key and the two secrets `up` uses.
3. `up`, as above: it asks before minting the DID, **the only irreversible step**, and writes the
   keys and DID into the spec. Each step checks first, so re-running finishes or reactivates.
4. Merge the spec, then `terraform apply` again: that publishes the handle's `_atproto` record.

## Rotating a key

- **Recovery key**: `keygen` a new one, put it first in the spec through a PR, then
  `apply --key-file <old recovery key> --i-mean-it`. Signed by the old recovery key, nothing can
  undo it. Destroy the old key once `plan` is clean.
- **Ops key**: add a KMS key version; `pubkey --kms $OPS/cryptoKeyVersions/<new>` replaces the
  second entry through a PR, then `apply --kms $OPS/cryptoKeyVersions/<old>` (bare `$OPS` is v1).
- **After a compromise**: `nullify --key-file <recovery key>` within 72 hours, then `up`.

## Tests

    yarn test        # unit: op construction, the plan diff, every safety rail. no network
    yarn test:live   # `up` and the custody scenarios on a real PLC and PDS. needs docker

`test:live` runs `up` against a local did-plc server and an invite-only PDS on dev's version,
files standing in for KMS and Secret Manager: stopped after genesis and resumed, re-run, and
reactivated. Then `plan` catches drift, the recovery key nullifies the ops key, and the PDS's
own key cannot sign for the DID (`test/live/scenarios.sh`). Verbs: `yarn identity help`.

## Safety rails

- `up` asks before genesis (`--yes` for scripts) and never mints over a spec that names a DID.
- `apply` refuses to empty `rotationKeys`, drop the recovery key, or replace every key at once,
  without `--i-mean-it`.
- `plcUrl` must be explicit (no `plc.directory` fallback); `--env prod` needs `--yes-really-prod`.
- Private material, passwords included, is never printed, logged, or written to the spec.
