# atproto-identity

Creates and maintains MAPLE's ATProto identity (its `did:plc`) and its account on MAPLE's PDS, so
that the live identity matches a reviewed file, `infra/identity/<env>.json`. Why it works this
way: [DESIGN.md](DESIGN.md). Who holds which key: [ADR 0002](../../docs/adr/0002-atproto-identity-key-custody.md).

## Before you start

```bash
cd services/atproto-identity   # every command below runs from here, on Node 22.15+
yarn install                   # the root install does not cover this package
gcloud auth login              # as someone in identity_signers (infra/gcp/envs/<env>.tfvars)
OPS=projects/digital-testimony-dev/locations/us-central1/keyRings/atproto/cryptoKeys/identity-ops
yarn identity help             # every command and flag
```

## Stand up the identity

```bash
# 1. On the recovery-key holder's own machine. Prints the did:key, then the private key: copy the
#    private key into your password manager yourself; nothing else keeps it.
yarn keygen

# 2. As a project owner: turns on Cloud KMS, then creates the ops key, ATP_PDS_PASSWORD and
#    identity_signers' grants (infra/gcp/README.md has the first-time init).
../../infra/gcp/scripts/bootstrap.sh dev
terraform -chdir=../../infra/gcp apply -var-file=envs/dev.tfvars

# 3. Writes the rotation keys into the spec, asks, mints the DID (cannot be undone), creates and
#    activates the account. If it stops, or the account is deactivated, run it again.
yarn up --env dev --kms $OPS --project digital-testimony-dev \
  --recovery-key <did:key from step 1> --email <account email> \
  --password-secret ATP_PDS_PASSWORD --admin-password-secret atproto-pds-admin-password

# 4. Merge the spec change through a PR; applying again from main publishes the _atproto record.
terraform -chdir=../../infra/gcp apply -var-file=envs/dev.tfvars
```

## Change the identity

The spec, `infra/identity/<env>.json`, is public and holds only what we decide (`up` writes `did`
once). `rotationKeys` is in priority order, recovery key then ops key: an earlier key can undo a
later one's operation within 72 hours. The PDS's repo signing key is not in it.

```json
{
  "did": "did:plc:…",
  "handle": "maple.pds-dev.mapletestimony.org",
  "pdsEndpoint": "https://pds-dev.mapletestimony.org",
  "plcUrl": "https://plc.directory",
  "rotationKeys": ["did:key:z…recovery", "did:key:z…ops"]
}
```

```bash
# 1. Edit the spec on a branch, then see what it would change in the live document. plan lists
#    each differing field, live against spec. CI cannot run it, so put its output in the PR.
yarn plan --env dev
# 2. Once the PR merges, from main: plan again (the live document may have moved), sign and
#    submit, and plan once more. Done when it says "no changes" and exits 0.
yarn plan --env dev
yarn apply --env dev --kms $OPS
yarn plan --env dev
# apply refuses to drop the recovery key or replace every key without --i-mean-it, and prod
# needs --yes-really-prod. A new handle or pdsEndpoint also needs PDS-side changes (not yet).
```

## Rotate a key, or recover after a compromise

```bash
# Recovery key: new one first in rotationKeys via a PR; sign with the OLD one; then destroy it.
yarn keygen
yarn apply --env dev --key-file <old recovery key file> --i-mean-it
yarn plan --env dev

# Ops key: a new KMS key version's did:key second via a PR; sign with the old one (bare $OPS = v1).
yarn identity pubkey --kms $OPS/cryptoKeyVersions/<new>
yarn apply --env dev --kms $OPS/cryptoKeyVersions/<old>

# Compromise: within 72 hours, the recovery key undoes the operation; up then repairs the rest.
yarn identity nullify --env dev --key-file <recovery key file>
yarn up --env dev --kms $OPS --project digital-testimony-dev --password-secret ATP_PDS_PASSWORD
```

## Tests

```bash
yarn test        # unit: how operations are built, the plan diff, every safety rail. No network
yarn test:live   # up and the custody scenarios against a real PLC and PDS. Needs Docker running
```
