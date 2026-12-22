# infra/gcp/ask-maple: design

How to apply it is [README.md](README.md). This file is what the root contains and why each piece
is shaped that way: the context you want before reading the HCL, not a second copy of it.

## The boundary

Terraform owns Ask MAPLE's Google Cloud resources: the database, both Cloud Run services, the
migration job, their accounts, grants, image repositories and secrets. It is a root of its own
rather than part of `infra/gcp`, whose design scopes it to atproto; it shares that root's state
bucket and its rules for grants (`*_iam_member` only, owners apply `iam.tf`). Firestore, which both
services read, stays with the `firebase` CLI.

Three things are deliberately not Terraform's:

- **Images.** CI builds and deploys every one (below).
- **Secret values.** State stores them in plaintext, so the root declares secrets and something
  else writes their versions: `scripts/bootstrap.sh` for the service token, a person for the
  `postgres` URL.
- **The schema.** `chat-agent/scripts/setup-db.ts` owns it, and runs from the chat's own image.

## Images

A Cloud Run service or job cannot exist without an image, and CI can only deploy to one that
exists. Terraform breaks the loop by making each on Google's sample image and then ignoring the
image for good; the first CI deploy replaces it. So applying config never rolls code, deploying
code never needs an apply, and a new environment needs nothing built by hand. The cost is that
"applied" is not "working": the services serve the sample page until CI's first run.

Images are tagged with the commit they were built from, so the running tag says what is running,
and rolling back is pointing the service at an older tag.

## Migrations

`setup-db` runs as the Cloud Run job `ask-maple-migrate`, which CI points at each new chat image and
runs to completion before moving the service. A failed migration leaves the service on its old
image, and the schema a new image needs is in place before it takes traffic. It does not run at
the chat's startup, because the chat's own login has no right to change the schema (below).
`setup-db` is idempotent, so running it on every deploy costs a job run and nothing else.

## The database

**Access.** The instance keeps a public IP but has no authorized networks and requires Google's
connector or `cloud-sql-proxy`, which check the caller's IAM permission and encrypt the connection.
Every login is an IAM identity: the chat as its service account, the migration job as its own, and
people only when named in `db_manual_logins`. No password is stored anywhere; the built-in
`postgres` user's is the break-glass way in. A private IP would need Cloud Run to reach a VPC, and
was left for later, since the connector already admits only IAM identities.

**Roles.** `ask_maple_owner`, a role nobody logs in as, owns every table. The chat may only read
and write rows, so a compromised or buggy chat cannot drop or alter anything. The migration job and
manual logins are members of `cloudsqlsuperuser`, which `setup-db` makes a member of the owner role,
so they act as it. Tables someone else made (dev's, by `postgres`, before this root) are handed to
the owner by `setup-db` as `postgres`, from `ask-maple-database-url`, which exists only while
`postgres_url_secret` is on. Whether an IAM login can create the owner role on a new database
without it depends on Cloud SQL, not this root; if it cannot, the job stops before changing
anything and says so.

**Retention.** Chats are deleted `retention_days` after their last message, by the daily job
`ask-maple-expire`, from the chat's own image, under the chat's own login: deleting rows needs no
more. Backups and recovery logs keep deleted chats for up to 7 days more, and a restore brings back
what was deleted since; the next run expires the old ones again, but not those people deleted.

**Keeping it.** Deletion protection and `prevent_destroy` on the instance and the database;
backups and point-in-time recovery, kept after the instance is deleted. Migrations only move
forward; a bad one is undone by a restore, not a rollback.

## Adopting hand-made resources

Some resources were made by hand before this root. Terraform cannot import only what exists, so
`adopt` names each resource to import, environment by environment, and `bootstrap.sh` refuses to go
on until it lists everything the project already has. Keys stay after the import, which does nothing
once state holds the resource. Grants are never imported: creating one that already exists changes
nothing. Secrets are always imported, since their values are always made outside Terraform.

## Spending

Anyone can make an account, so the chat's model spend needs a ceiling. Three layers: the token caps
and the spend cap stop it, and the alerts only tell someone.

- **Token caps** in the chat (`token_budgets`): per person, briefs together, and everyone together,
  per calendar month. A question or brief is refused once a cap is reached. They count tokens, not
  dollars, because tokens are what the model reports per call; at the measured mix (87% input) a
  million tokens is about $2.30 (dev, December 2026: 8-14k tokens a question at $1.50/M input and
  $7.50/M output), so the global cap is set from the dollar ceiling at that rate: $50 a month on
  prod, $12 on dev.
- **Alerts** (`monitoring.tf`): Gemini tokens burning at a tenth of the month's cap in a day, and
  any global or briefs cap reached, since everyone is then refused until the 1st.
- **A spend cap** on Vertex AI in the project, enforced by Google: past it, every Vertex AI call in
  the project is refused until the 1st or until someone lifts it. It catches what the token caps
  don't count, and it belongs above them, so that people see the chat's own limit notice first. It
  emails billing admins and project owners at 50, 80 and 100%, and Google allows no other
  recipients, so `alert_channels` does not hear of it. There is no billing budget as well: Google
  counts the spend cap as one, and refuses a second on the same project and service. It is set by
  hand: the Terraform provider's `spend_cap` was merged in December 2026, after 8.12.0, and this
  root is on 7.x.
