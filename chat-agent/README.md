# Ask MAPLE agent

A chat agent that answers residents' questions about Massachusetts bills and the testimony on them. It runs as its own service. The site's `/chat` pages talk to it through the site's API routes.

```
browser ──Firebase ID token──▶ /api/copilotkit, /api/chat/*  (Next.js)
                                  │ verifies the token, sends the uid
                                  ▼
                               chat-agent (Express, this folder) ──in-process──▶ mcp-server/queries.ts ──▶ Firestore, Vertex AI
                                  │
                                  └─▶ Postgres: threads, checkpoints, memory, token usage
```

- **Agent:** LangChain v1 `createAgent` (a LangGraph ReAct loop) with Gemini on Vertex AI. Middleware enforces a monthly token budget per user and a global cap, at most 6 tool calls per turn (after the sixth the model is told to answer from what it has, with no further lookups), history trimming, Stop, usage recording, and a memory of each finished turn.
- **Tools:** `search_bills`, `search_testimony` and `list_sponsors` run the MCP server's own queries (`mcp-server/queries.ts`) in-process, so there is no HTTP hop, agent key or MCP rate limit. `src/mcp.ts` maps their results to what the model and the chat cards read. Direct reads answer what search by meaning can't: `get_bill` (where a bill stands, following new drafts to the bill that carries on, and its conference committee), `get_bill_hearings`, `get_bill_lobbying`, `get_bill_votes` (roll calls), `get_sponsored_bills` and `find_legislators` (by name, or who represents a town); the MCP server registers the same queries under the same names. `search_my_past_chats` searches the user's own earlier chats with pgvector.
- **Google Cloud access:** the service runs in the project that holds MAPLE's Firestore. Its service account reads Firestore and calls Vertex AI (Gemini for answers, `gemini-embedding-001` for memory, `text-embedding-005` for search) with Application Default Credentials; there is no API key. It can read the whole database, so every read goes through the shared queries, which mask private authors; `src/mcp.ts` also drops each testimony's `path`.
- **Users:** the site verifies the Firebase ID token and sends the uid in `x-ask-maple-user`, together with the shared `AGENT_SERVICE_TOKEN`. The service scopes every thread, memory and budget to that uid, and answers 404 for anyone else's thread. `DELETE /threads/:id` removes a conversation with its history and the memories it made.
- **Research briefs:** `POST /briefs {billId, court?}` returns a brief on one bill for legislative staff (`src/brief.ts`). Its data is gathered in code through the shared queries, not by the model: the bill, the General Laws sections it names (current text from malegislature.gov), every testimony submission, hearings, lobbying disclosures and the bills malegislature.gov lists as similar. The model writes only two sections, what the bill does and the arguments made in testimony; `src/briefChecks.ts` removes any sentence citing a bill, law, link or dollar amount that isn't in the data, keeps only quotes found word for word in testimony from organizations or legislators, and takes each theme's position and count from the testimony it cites. Briefs are cached in Postgres (`bill_briefs`) by a hash of their sources, so everyone sees the same brief until the sources change, and they count against `BRIEF_MONTHLY_TOKEN_BUDGET` instead of the caller's cap. The site's `/brief/[court]/[billId]` page shows them where the `legislatorBrief` flag is on.
- **Streaming:** `POST /runs` streams AG-UI events. The site uses CopilotKit headless (no CopilotKit UI); all chat components are in `components/chat/`.

## Run locally

Needs Node 24.

```bash
cd chat-agent
yarn install
cp .env.example .env   # fill it in
yarn setup-db          # chat tables and LangGraph checkpoint tables; safe to re-run
yarn start             # http://127.0.0.1:2024
```

`yarn start` needs the root `yarn install`, because the agent loads `mcp-server/queries.ts`. From a checkout, though, the bill, testimony and sponsor tools fail with "The default Firebase app does not exist": `queries.ts` resolves `firebase-admin` from `mcp-server/` or the repo root, a different copy from the one the agent initializes. They work in the Docker image, which has one copy (`docker build -f chat-agent/Dockerfile .` from the repo root), with Google credentials that can read the dev Firestore: `gcloud auth application-default login`, once a maintainer has added you to `digital-testimony-dev`. Chat, memory, budgets and Stop work either way.

Then run the site with these server env vars, and open `/chat` signed in:

```
CHAT_AGENT_URL=http://127.0.0.1:2024
AGENT_SERVICE_TOKEN=<same value as chat-agent/.env>
COPILOTKIT_TELEMETRY_DISABLED=true
```

## Tests and evals

```bash
yarn --cwd chat-agent test        # fake model, PGlite; no network
yarn --cwd chat-agent check-types
yarn --cwd chat-agent evals       # live: needs the service running, a real model and Firestore access
```

The eval cases are in `evals/cases.json` and the checks they can ask for in `evals/checks.ts`, which `test/evalChecks.test.ts` covers. The checks are structural, plus a phrase screen for answers that take a side on a bill; the run's summary reports how many answers it flagged. Read flagged answers by hand: the screen is not a judgment.

The site's chat tests are in `components/chat/*.test.ts(x)` and run with the root `yarn test`.

## Deploy

The service, its database and the MCP server are described in Terraform: [`infra/gcp/ask-maple`](../infra/gcp/ask-maple/README.md) says how to deploy. In Cloud Run it reaches Cloud SQL through Google's connector, logged in with IAM as its service account (`CLOUDSQL_INSTANCE`, `DB_USER`, `DB_NAME`; `src/db.ts`), so there is no database password. Before a new image serves, `scripts/setup-db.ts` runs from it as a Cloud Run job, which also keeps the database's roles: an owner role owns the tables, and the chat may only read and write rows. `scripts/expire.ts` runs daily as another job and deletes chats past `RETENTION_DAYS` (default 90): a conversation 90 days after its last message, a memory or month's token count 90 days after it was written. The site shows the chat only where the `askMaple` flag is on (`components/featureFlags.ts`). It has no nav link; `/chat` is reached by URL.
