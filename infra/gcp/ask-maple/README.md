# Ask MAPLE on GCP

The chat's Cloud SQL database, its Cloud Run service (`ask-maple-agent`), the MCP server
(`maple-mcp-server`), their service accounts, grants, image repositories and secret. One state per
environment (`envs/<env>.*`), in `infra/gcp`'s bucket. Applies are human-run, as for `infra/gcp`;
images are not: Terraform makes each service on Google's sample image, and CI deploys every real one.
What is in here and why: [DESIGN.md](DESIGN.md).

## Permissions

`roles/editor` on the environment's project for everything, and `roles/owner` for `iam.tf`'s grants.
Where `billing_budget_usd` is set (dev and prod), every plan and apply also reads its budget on the billing
account: Billing Account Costs Manager there, or plan and apply stop at the budget.

## Deploy

CI deploys every image: it builds it, tags it with the commit, runs the migration job on the chat's,
then moves the service to it. Terraform never changes an image. Config changes are applied by hand:

```sh
terraform -chdir=infra/gcp/ask-maple init -reconfigure -backend-config=envs/dev.gcs.tfbackend
terraform -chdir=infra/gcp/ask-maple apply -var-file=envs/dev.tfvars
```

## A new environment

1. `infra/gcp/ask-maple/scripts/bootstrap.sh <env>`: APIs, the service token, and a check for
   resources made by hand. It names any the environment's `adopt` must list, so the apply imports
   them.
2. Apply (Deploy, above). The services serve Google's sample page until step 4.
3. Raise the Vertex AI spend cap from $5 to `billing_budget_usd` (console, Budgets & alerts).
4. Run both Ask MAPLE deploy workflows on the environment's branch, from the Actions tab; the chat's
   runs the first migration (The database, below).
5. In Vercel, `CHAT_AGENT_URL` is the `agent_url` output, and `AGENT_SERVICE_TOKEN` is
   `gcloud secrets versions access latest --secret=ask-maple-agent-token --project=<project>`.

## The database

Nobody connects by IP address, and nobody needs a password: the chat and the migration job log in
with IAM, through Google's connector. To look inside by hand, add your Google account to
`db_manual_logins` in the environment's tfvars, apply, and connect with `cloud-sql-proxy
--auto-iam-authn <sql_connection_name output>`; take it out when done. Without one, reset
`postgres`'s password with `gcloud sql users set-password`. Before CI moves the chat to a new image,
it runs `setup-db` from it as the job `ask-maple-migrate` (`migrate.tf`); if that fails, the service
keeps its image. The role `ask_maple_owner` owns every table; the chat may only read and write rows.
What the job's login may not do (dev's first run, which takes over tables `postgres` made) it does
as `postgres`, from `ask-maple-database-url`, made by hand, while `postgres_url_secret` is `true`;
without it, it fails and says so. Once that run has passed, set it back to `false` and apply: that
deletes the secret. Every day at 08:00 UTC, Cloud Scheduler runs `ask-maple-expire` (`expire.tf`),
which deletes chats older than `retention_days`; CI points it at each new image, so apply first.

## Rollback

- **An image**: revert the commit and merge, or at once
  `gcloud run services update <service> --image=<previous tag>`. Tags are commits; the repository
  keeps them. Migrations do not roll back.
- **Config**: revert and apply.
- **Data**: point-in-time restore from the console or `gcloud sql backups restore`; 7 days of logs,
  7 daily backups, kept after the instance is deleted.
- **Teardown**: refused by design (`prevent_destroy`, deletion protection on the instance).

## Cost

| Resource                                 |        dev |       prod |
| ---------------------------------------- | ---------: | ---------: |
| Cloud SQL Postgres, `db-g1-small`, 730 h |     $25.55 |     $25.55 |
| Cloud SQL SSD storage, 10 GiB            |      $1.70 |      $1.70 |
| **Total**                                | **$27.25** | **$27.25** |

Excluded because they scale with use: Cloud Run (both services scale to zero; `mcp_min_instances`
keeps the MCP server warm at a cost), Vertex AI (capped by `token_budgets`, DESIGN.md, Spending), backups
($0.08/GiB-month), storage growth ($0.17/GiB-month, autoresize), images ($0.10/GiB-month). A public
IPv4 bills ($0.01/h) only while the instance is stopped. Too small to table: Secret Manager,
Cloud Scheduler, service accounts, IAM. List prices, us-central1, read 2026-12-14 from the Cloud
Billing Catalog API. Prod is a projection: unapplied.
