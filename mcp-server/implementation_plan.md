This document describes the implemented MCP server enabling AI-powered RAG over MAPLE legislative data.

| Category       | Description                                                                                                                                                                                                        |
| :------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Goals**      | • Inform and empower constituents for policy change<br>• Increase engagement between legislature and constituents<br>• Grow MAPLE usage by organizations, advocates, and journalists                               |
| **Jobs**       | • "Tell me about bills that would..." (RAG over bills)<br>• "Tell me what people are saying about..." (RAG over testimony)<br>• "Tell me about the 2026 ballot questions regarding..." (RAG over ballot questions) |
| **Mechanisms** | • Deploy AI features on MAPLE<br>• Enable 3rd parties (sites, Agent Skills)<br>• Enable individual authorized users to leverage MAPLE data                                                                         |

## Architecture

### High-level data flow

```mermaid
graph TD
    FB[(Firestore: Bills, Testimony, Ballot Qs)] -->|vector_embedding field| FV[Firestore Vector Index]
    VA[Vertex AI\ntext-embedding-005] -->|backfill + triggers| FB
    FV -->|findNearest| MCP[MCP Server\nCloud Run]
    MCP --> M1[MAPLE App\nmapletestimony.org]
    MCP --> M2[3rd Party AI Clients\nClaude, ChatGPT, etc.]
```

### Auth flow

```mermaid
sequenceDiagram
    participant C as AI Client
    participant F as Firebase Function\nmcpProxy
    participant CR as Cloud Run\nmcp-server
    participant FS as Firestore\nagentKeys

    C->>F: POST /api/mcp\nX-Maple-Token: Bearer <maple-token>
    Note over F: Firebase strips Authorization header\nfrom allUsers-accessible functions,\nso X-Maple-Token is used instead
    F->>F: Fetch GCP identity token\nfrom metadata server
    F->>CR: POST /mcp\nAuthorization: Bearer <gcp-id-token>\nX-Maple-Authorization: Bearer <maple-token>
    Note over CR: Cloud Run IAM validates\nGCP identity token
    CR->>CR: Try Firebase ID token verification
    alt Firebase ID token
        CR-->>F: next() — user authenticated
    else Agent Key
        CR->>FS: GET agentKeys/{token}
        FS-->>CR: {active: true, ...}
        CR-->>F: next() — agent authenticated
    else Invalid
        CR-->>F: 401 + help URL
    end
    CR->>CR: Rate limit check\n(60/min, 1000/day per token)
    CR->>CR: Embed query via Vertex AI\nfindNearest in Firestore
    CR-->>F: MCP JSON response
    F-->>C: MCP JSON response
```

## Environments

- **DEV**: Project `digital-testimony-dev`. Cloud Run service and Firebase Function deployed and tested.
- **PROD**: Project `digital-testimony-prod`. Embeddings backfilled; deployment pending.

## What's implemented

### Firestore vector search

- **Vector indexes**: All required composite indexes in `firestore.indexes.json` — deployed to dev and prod.
- **Embedding model**: `text-embedding-005` (768 dimensions) via Vertex AI Predict API.
- **Backfill**: `scripts/firebase-admin/backfill-embeddings-parallel.ts` — pages through each collection and embeds only documents missing an embedding (concurrency=8, exponential backoff on quota errors). Writes the same hash as the triggers.
- **Migration**: `scripts/firebase-admin/migrate-embeddings-to-vector.ts` — one-time migration of plain-array embeddings to Firestore `VectorValue` format (required for `findNearest`).
- **Continuous sync**: `functions/src/search/createVectorIndexer.ts` triggers on document write to keep embeddings current. The Vertex AI client is loaded lazily: every function shares one bundle, and importing it at load time pushes them all past their default 256 MiB memory limit.
- **Hearing transcripts**: `functions/src/hearings/transcriptSegments.ts` splits each transcript's paragraphs into segments of about a minute, at `transcriptions/{id}/transcriptSegments/{n}`, with the hearing's id, court, committee, date, bills and video. The transcription webhook writes them when a transcript arrives, and `syncTranscriptSegmentToVectorIndex` embeds them. For transcripts from before this, `yarn firebase-admin run-script backfillTranscriptSegments --env dev --dryRun` lists what it would write, and without `--dryRun` it writes and embeds up to `--limit` transcripts (25 by default) a run. Firestore rules don't open the segments to clients.

### MCP server (`mcp-server/`)

17 tools implemented in `tools.ts`:

| Tool                         | Description                                                                                                                                            |
| :--------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_bills`               | Vector search on bills. Filters: `legislationType`, `topic`, `committee`, `primarySponsor`, `court`, `includeFullText`                                 |
| `search_testimony`           | Vector search on testimony. Filters: `policyType`, `policyId`, `authorDisplayName`, `court`                                                            |
| `search_ballot_questions`    | Vector search on ballot questions                                                                                                                      |
| `search_policies`            | Unified search across bills + ballot questions, sorted by relevance                                                                                    |
| `list_topics`                | Returns all valid AI-assigned topic tags by category                                                                                                   |
| `list_committees`            | Returns active committee names for use as filters                                                                                                      |
| `list_sponsors`              | Returns primary sponsor names for use as filters                                                                                                       |
| `get_bill`                   | Where a bill stands; follows new drafts and reprints to the bill that carries on, and finds its conference committee                                   |
| `get_bill_hearings`          | A bill's committee hearings, with video and transcript availability                                                                                    |
| `get_bill_lobbying`          | Lobbying disclosures naming a bill, positions as filed, no dollar amounts                                                                              |
| `get_bill_votes`             | Roll calls on a bill: tally, and how a named legislator voted                                                                                          |
| `get_sponsored_bills`        | The bills a legislator filed as primary sponsor                                                                                                        |
| `find_legislators`           | Legislators by name, or who represents a city or town                                                                                                  |
| `search_hearings`            | Hearings by bill, committee, dates, location, video or transcript; newest first                                                                        |
| `get_hearing`                | One hearing: agenda and its bills, location, videos, whether each transcript is finished                                                               |
| `search_hearing_transcripts` | Search by meaning over transcript segments (word search for bill numbers, or when nothing matches); passages with their time and a link to that moment |
| `get_hearing_transcript`     | A time range of one video's transcript, with automatic speaker labels (never named)                                                                    |

Auth (`auth.ts`): checks `X-Maple-Authorization` → `X-Maple-Token` → `Authorization` in that order. Accepts Firebase ID Token or agent key.

Rate limiting (`rateLimit.ts`): 60 req/min and 1,000 req/day per token, in-memory.

Transports: HTTP (`index-http.ts`) for Cloud Run; stdio (`index.ts`) for local use.

### Deployment

- **Cloud Run**: `mcp-server/Dockerfile` (two-stage build). The service, `max-instances=2` and IAM-checked callers, is in Terraform (`infra/gcp/ask-maple`); each merge that changes `mcp-server/` deploys its image, `main` to `digital-testimony-dev` and `prod` to `digital-testimony-prod` (`.github/workflows/deploy-mcp-server.yml`).
- **Firebase Function proxy**: `functions/src/mcp/proxy.ts` (`mcpProxy`). Deployed to dev. Exposes `/api/mcp` via `firebase.json` hosting rewrite once hosting is deployed.
- **Billing budget**: $60/month alert on dev.

### User guide

New page at `/learn/ai-tools` (Learn nav menu) explaining setup for non-technical advocates, including Claude Desktop and ChatGPT instructions, example queries, and privacy notes.

## Remaining work (before prod deploy)

- [ ] Deploy Cloud Run + `mcpProxy` to prod
- [x] CI/CD pipeline for Cloud Run image build and deploy on merge
- [ ] Hosting deploy needed to activate `/api/mcp` rewrite — nav link should not be publicly promoted until complete

## Cost estimates

| Component            | 25 queries/day    | 500 queries/day   |
| :------------------- | :---------------- | :---------------- |
| Vertex AI Embeddings | ~$0.00            | ~$0.08/month      |
| Firestore Reads      | $0.00 (free tier) | $0.00 (free tier) |
| Cloud Run Compute    | $0.00 (free tier) | $0.00 (free tier) |
| **Total**            | **~$0.00**        | **~$0.08/month**  |

One-time backfill cost (dev + prod, ~27k docs): ~$3.
