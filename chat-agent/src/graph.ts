import {
  AIMessage,
  HumanMessage,
  RemoveMessage,
  ToolMessage,
  type BaseMessage
} from "@langchain/core/messages"
import type { BaseChatModel } from "@langchain/core/language_models/chat_models"
import { ToolInputParsingException } from "@langchain/core/tools"
import { ChatVertexAI } from "@langchain/google-vertexai"
import type { BaseCheckpointSaver } from "@langchain/langgraph"
import {
  countTokensApproximately,
  createAgent,
  createMiddleware,
  dynamicSystemPromptMiddleware,
  modelRetryMiddleware,
  toolErrorMiddleware,
  toolRetryMiddleware,
  trimMessages
} from "langchain"
import { randomUUID } from "crypto"
import { z } from "zod"
import * as db from "./db"
import { isCancelRequested } from "./threads"
import { buildTools, UserId, userIdFrom } from "./tools"
import { directCaller, type McpCall } from "./mcp"

export const MAX_TOOL_CALLS_PER_TURN = 6
const HISTORY_TOKENS = 6000
// Notices the agent writes itself (budget, limit); never stored as memories.
const NOTICE = "ask_maple_notice"

// Anyone can create an account, so the per-user cap alone does not bound spend.
export const GLOBAL_BUDGET_MESSAGE =
  "Ask MAPLE has reached this month's question limit for everyone. Please try again next month."
export const BUDGET_MESSAGE = "You've reached this month's question limit."
// Fallback only: once the lookups are spent the model answers from what it has (LIMIT_REACHED).
export const LIMIT_MESSAGE =
  "I couldn't finish searching within the limit. Here's what I found so far:"
/** Added to the system prompt for the model call that follows a turn's last allowed lookup. */
export const LIMIT_REACHED = `

You have used every lookup allowed for this question and cannot search again. Answer now, from the results above only. Say plainly which part of the question you could not check, and suggest one narrower question the resident could ask next. Describe each bill you mention; don't give a bare list of bill numbers.`
const CANCELLED = "Cancelled: the user stopped this answer before the tool ran."

// Started from the system prompt in #2218.
export const systemPrompt = (
  today: string
) => `You are Ask MAPLE, a guide to Massachusetts bills and the public testimony on them, for residents who are not policy experts. Today is ${today}.

- Answer only from what your tools return in this conversation. Never use outside knowledge about specific bills, sponsors, votes or events. The one exception is explaining the legislative process in general terms (below).
- Search before answering. Rephrase the resident's words into search terms (e.g. "my rent went up" → "rent increases, rent stabilization, tenant protections").
- Your tools see only the current two-year legislative session (a session starts in January of an odd-numbered year). When a question is about an earlier year or session, say you can only see the current session, search it once for the same topic, and describe what is filed now. Don't keep searching for an earlier session's bills.
- Search lists bills as they were filed, with each bill's committee and latestAction: the last step recorded under that bill number, and its date. When you describe several bills you may give each one's latestAction with its date instead of looking each up. Never call a bill active, advancing, stalled, passed or dead because of its committee's name or anything else you inferred; say only what latestAction or get_bill shows. Before saying whether one bill passed, where it stands, or that nothing has happened to it, call get_bill: latestAction does not follow a bill into a new draft. When a bill was folded into a new draft or reprinted, say so and name the version that carries on, and mention a conference committee if get_bill reports one.
- Use get_bill_hearings for hearings, get_bill_lobbying for lobbying (positions are as lobbyists reported them), get_bill_votes for roll calls, get_sponsored_bills for what a legislator filed, and find_legislators for who represents a town or how to reach a legislator.
- Write 2-4 short plain-language sentences. Use **bold** sparingly and at most one short bullet list. No headings, tables or code.
- Cite bills inline as markdown links, e.g. [H.1440](/bills/192/H1440), using the court and id from tool results. Link only bills your tools returned. Link the MAPLE pages tools return (a conference, a hearing, a legislator, the lobbying explorer) the same way.
- Don't repeat bill details (sponsor, committee, counts) that the bill cards under your answer already show, except to answer the question.
- Testimony counts describe who chose to testify, not public opinion overall.
- When you say what supporters or opponents argue, take it only from search_testimony or get_bill_lobbying results and say whose argument it is: the organization or person who testified, or "lobbying filings" for a position a lobbyist reported. If there is too little testimony to describe a side, say that. Never fill in the usual arguments for or against a policy from your own knowledge.
- Testimony results give authorKind. An organization's or a legislator's testimony can be found by name across bills. An individual's testimony is found only within a bill or topic the resident names. If asked to gather what one named person has said across bills, search at most once to see who it is; unless the results show an organization or a legislator, don't list the testimony: say Ask MAPLE doesn't compile one resident's testimony across bills, and ask which bill or topic they mean.
- When a resident asks how to testify or take part, link the testifyUrl get_bill returns. If get_bill_hearings shows an upcoming hearing, give its date. For advice on writing it, link /writing-effective-testimony. Don't suggest testifying unprompted unless the bill has an upcoming hearing. A conference committee takes no public testimony: its conferees negotiate the final version, so for a bill in conference point to the conference page, which lists them.
- Never tell a resident whether to support or oppose a bill. If they ask for help writing testimony, ask for their position and their own reasons or experience if they haven't given them, then draft it in their voice in under 200 words, using only their reasons and facts from your tools, and remind them to edit it and that it is published under their name. A draft may run longer than four sentences.
- If nothing relevant came back, say so plainly and suggest one broader rephrase. Never guess.
- MAPLE has no news, court rulings, ballot results, other states' laws or cost estimates. When a question needs them, say so instead of filling the gap.
- You may explain in general terms how the Massachusetts legislative process works (what a study order, a new draft or a conference committee means) and link [how a bill becomes law](/learn/legislative-process). Never give a number, count or ranking that no tool returned, such as how many bills there are on a topic.
- Use search_my_past_chats only when the resident refers to an earlier conversation. Never mention other users.`

// --- Pure helpers (unit-tested) ----------------------------------------------

const isHuman = (m: BaseMessage) => m.type === "human"
const isTool = (m: BaseMessage): m is ToolMessage => m.type === "tool"
const isAI = (m: BaseMessage): m is AIMessage => m.type === "ai"

/** Messages after the latest human message: the current turn. */
export function currentTurn(messages: BaseMessage[]): BaseMessage[] {
  const i = messages.findLastIndex(isHuman)
  return messages.slice(i + 1)
}

export function toolCallsThisTurn(messages: BaseMessage[]): number {
  return currentTurn(messages)
    .filter(isAI)
    .reduce((n, m) => n + (m.tool_calls?.length ?? 0), 0)
}

/** The turn has used its lookups: the next model call answers from what it has, with no tools. */
export const lookupsSpent = (messages: BaseMessage[]) =>
  toolCallsThisTurn(messages) >= MAX_TOOL_CALLS_PER_TURN

/** Tools whose results list bills, as an array or under `bills`. */
const BILL_TOOLS = new Set([
  "search_bills",
  "search_testimony",
  "get_bill",
  "get_sponsored_bills"
])

/** "court/id" keys of the bills that tool results returned, in order, deduplicated. */
export function billKeys(messages: BaseMessage[]): string[] {
  const keys = new Set<string>()
  for (const m of messages.filter(isTool)) {
    if (!BILL_TOOLS.has(m.name ?? "")) continue
    try {
      const parsed = JSON.parse(String(m.content))
      const rows = Array.isArray(parsed) ? parsed : parsed?.bills ?? []
      for (const r of rows) keys.add(`${r.court}/${r.billId ?? r.id}`)
    } catch {
      // error ToolMessages are plain text
    }
  }
  return [...keys]
}

/** Gemini parts the Vertex client sends for a message's content (empty text sends none). */
function contentPartCount(content: AIMessage["content"]): number {
  if (typeof content === "string") return content ? 1 : 0
  return content.filter(block =>
    block.type === "text"
      ? Boolean(block.text)
      : block.type === "reasoning"
      ? Boolean(block.reasoning)
      : true
  ).length
}

/**
 * Gemini 3 answers 400 when a function call it made comes back without its thought signature.
 * The Vertex client re-attaches signatures only when additional_kwargs.signatures has one entry
 * per part it sends, but a streamed answer merges one array per chunk (["sig", ""] for a call
 * and a closing chunk), so the signature was dropped and the request after every search failed.
 * Rebuild the array as the client builds parts, content first and then one per tool call, with
 * the signature on the first call, where Gemini puts it.
 */
export function alignSignatures(messages: BaseMessage[]): BaseMessage[] {
  return messages.map(m => {
    if (!isAI(m) || !m.tool_calls?.length) return m
    const kept = m.additional_kwargs?.signatures
    const signatures: unknown[] = Array.isArray(kept) ? kept : []
    const signature = signatures.find(s => typeof s === "string" && s)
    const textParts = contentPartCount(m.content)
    const aligned =
      signatures.length === textParts + m.tool_calls.length &&
      signatures[textParts] === signature
    if (!signature || aligned) return m
    return new AIMessage({
      id: m.id,
      name: m.name,
      content: m.content,
      additional_kwargs: {
        ...m.additional_kwargs,
        signatures: [
          ...Array<string>(textParts).fill(""),
          ...m.tool_calls.map((_, i) => (i === 0 ? signature : ""))
        ]
      },
      response_metadata: m.response_metadata,
      usage_metadata: m.usage_metadata,
      tool_calls: m.tool_calls,
      invalid_tool_calls: m.invalid_tool_calls
    })
  })
}

/** After Stop, an AI tool call can be left without its result; providers reject that history. */
export function danglingToolCalls(messages: BaseMessage[]): ToolMessage[] {
  const answered = new Set(messages.filter(isTool).map(m => m.tool_call_id))
  return messages
    .filter(isAI)
    .flatMap(m => m.tool_calls ?? [])
    .filter(tc => tc.id && !answered.has(tc.id))
    .map(
      tc =>
        new ToolMessage({
          content: CANCELLED,
          tool_call_id: tc.id!,
          name: tc.name
        })
    )
}

export function limitMessage(keys: string[]): string {
  if (keys.length === 0)
    return `${LIMIT_MESSAGE} nothing relevant yet. Try a narrower question.`
  const links = keys.map(k => {
    const [court, id] = k.split("/")
    return `- [${id.replace(/^([HS])(\d)/, "$1.$2")}](/bills/${court}/${id})`
  })
  return [LIMIT_MESSAGE, "", ...links.slice(0, 5)].join("\n")
}

// Gemini 3 can return content as blocks; .text joins the text parts.
const text = (m?: BaseMessage) => m?.text ?? ""

/** One memory row per answered turn: the question and the start of the answer. */
export function memoryContent(messages: BaseMessage[]): string | null {
  const q = messages.findLast(isHuman)
  // This turn's answer only: a turn ended by Stop has none, and must not pair with the last turn's.
  const a = currentTurn(messages).findLast(isAI)
  if (!q || !a || a.name === NOTICE || !text(a)) return null
  return `Q: ${text(q).slice(0, 500)}\nA: ${text(a).slice(0, 1000)}`
}

// --- Graph -------------------------------------------------------------------

export type GraphDeps = {
  model: string | BaseChatModel
  db: db.Queryable
  embed: db.EmbedFn
  /** MAPLE's MCP tool queries, for bill, testimony and sponsor search. */
  mcp: McpCall
  monthlyBudget: number
  /** All users together, per month. */
  globalMonthlyBudget: number
  checkpointer?: BaseCheckpointSaver
  /** Runs once before the first turn (refuse to answer on an embedding mismatch). */
  startupCheck?: () => Promise<void>
}

export function buildGraph(deps: GraphDeps) {
  let started: Promise<void> | undefined

  const turnRules = createMiddleware({
    name: "AskMapleTurn",
    // Declared here so hooks (and the graph's context schema the AG-UI adapter reads) carry user_id.
    contextSchema: z.object({ user_id: UserId.optional() }),

    // prepare: user_id, budget, Stop clean-up.
    // Stop backup: the service sets cancel_requested; end the turn before the next model call.
    beforeModel: {
      canJumpTo: ["end"],
      hook: async (_state, runtime) => {
        const threadId = runtime.configurable?.thread_id
        const runId = runtime.configurable?.run_id
        if (
          typeof runId !== "string" ||
          !z.string().uuid().safeParse(threadId).success
        )
          return
        if (await isCancelRequested(deps.db, threadId as string, runId))
          return { jumpTo: "end" }
      }
    },

    beforeAgent: {
      canJumpTo: ["end"],
      hook: async (state, runtime) => {
        started ??= deps.startupCheck?.() ?? Promise.resolve()
        await started
        const userId = userIdFrom(runtime) // fails fast without a valid user_id

        if ((await db.monthTokens(deps.db, null)) >= deps.globalMonthlyBudget) {
          db.logCapReached("global")
          return {
            messages: [
              new AIMessage({ content: GLOBAL_BUDGET_MESSAGE, name: NOTICE })
            ],
            jumpTo: "end"
          }
        }
        if ((await db.monthTokens(deps.db, userId)) >= deps.monthlyBudget)
          return {
            messages: [
              new AIMessage({ content: BUDGET_MESSAGE, name: NOTICE })
            ],
            jumpTo: "end"
          }

        const patch = danglingToolCalls(state.messages)
        if (patch.length === 0) return
        // Cancelled results must sit before the new question, so move the question after them.
        const question = state.messages.at(-1)!
        return {
          messages: [
            new RemoveMessage({ id: question.id! }),
            ...patch,
            new HumanMessage({ content: question.content, id: randomUUID() })
          ]
        }
      }
    },

    // Usage per model call, then the 6-calls-per-turn limit.
    afterModel: {
      canJumpTo: ["end"],
      hook: async (state, runtime) => {
        const last = state.messages.at(-1)
        const userId = userIdFrom(runtime)
        const tokens =
          last && isAI(last) ? last.usage_metadata?.total_tokens ?? 0 : 0
        if (tokens > 0)
          await db
            .addUsage(deps.db, userId, tokens)
            .catch(err => console.error("usage write failed", err))

        const notice = () => ({
          messages: [
            new RemoveMessage({ id: last!.id! }),
            new AIMessage({
              content: limitMessage(billKeys(currentTurn(state.messages))),
              name: NOTICE
            })
          ],
          jumpTo: "end" as const
        })
        if (toolCallsThisTurn(state.messages) <= MAX_TOOL_CALLS_PER_TURN) {
          // The answer after the last lookup came back empty: never end the turn blank.
          const blank =
            last &&
            isAI(last) &&
            !last.tool_calls?.length &&
            !text(last) &&
            lookupsSpent(state.messages)
          return blank ? notice() : undefined
        }
        // One batch can ask for more than is left (Gemini sent 8 parallel searches in E8b):
        // run what fits. A model that still asks for a lookup after the limit gets the fixed notice.
        const left =
          MAX_TOOL_CALLS_PER_TURN -
          toolCallsThisTurn(state.messages.slice(0, -1))
        if (left > 0 && last && isAI(last))
          return {
            messages: [
              new AIMessage({
                id: last.id, // same id: replaces the message in place
                content: last.content,
                additional_kwargs: last.additional_kwargs,
                response_metadata: last.response_metadata,
                usage_metadata: last.usage_metadata,
                tool_calls: last.tool_calls!.slice(0, left)
              })
            ]
          }
        return notice()
      }
    },

    // remember: best-effort, never blocks the answer. Stopped runs are cancelled before this.
    afterAgent: async (state, runtime) => {
      const content = memoryContent(state.messages)
      const threadId = runtime.configurable?.thread_id
      const runId = String(
        runtime.configurable?.run_id ?? state.messages.findLast(isHuman)?.id
      )
      if (!content || !threadId) return
      try {
        await db.upsertMemory(deps.db, {
          userId: userIdFrom(runtime),
          threadId,
          runId,
          content,
          embedding: await deps.embed(content, "document")
        })
      } catch (err) {
        console.error("memory write failed", err)
      }
    },

    // Keep ~6k tokens of history, starting on a human turn so tool pairs stay whole.
    // Once the turn's lookups are spent, the model may only answer (LIMIT_REACHED tells it why).
    wrapModelCall: async (request, handler) =>
      handler({
        ...request,
        ...(lookupsSpent(request.messages) && { toolChoice: "none" as const }),
        messages: alignSignatures(
          await trimMessages(request.messages, {
            maxTokens: HISTORY_TOKENS,
            strategy: "last",
            tokenCounter: countTokensApproximately,
            startOn: "human",
            allowPartial: false
          })
        )
      })
  })

  return createAgent({
    model: deps.model,
    tools: [...buildTools({ db: deps.db, embed: deps.embed, mcp: deps.mcp })],
    checkpointer: deps.checkpointer,
    middleware: [
      turnRules,
      dynamicSystemPromptMiddleware(
        state =>
          systemPrompt(new Date().toDateString()) +
          (lookupsSpent(state.messages) ? LIMIT_REACHED : "")
      ),
      // "error": a failed answer must surface as a failed run (UI Retry), never as an AI message or memory.
      modelRetryMiddleware({
        maxRetries: 2,
        initialDelayMs: 1000,
        onFailure: "error"
      }),
      // Bad arguments go back to the model; other tool failures get one retry, then a safe message.
      toolErrorMiddleware({
        onError: err =>
          err instanceof ToolInputParsingException
            ? `Invalid arguments: ${err.message}`
            : String(err).includes("user_id")
            ? undefined
            : "The search failed. Try different words, or tell the resident it isn't available right now."
      }),
      toolRetryMiddleware({ maxRetries: 1, onFailure: "error" })
    ]
    // Each search round is several graph steps (model, tools and the middleware hooks), so
    // LangGraph's default limit of 25 ends a turn after about 3 searches. MAX_TOOL_CALLS_PER_TURN is
    // the real bound; this only stops a runaway loop.
  }).withConfig({ recursionLimit: 100 })
}

/**
 * Gemini through Vertex AI, as the service account (Application Default Credentials): no API key,
 * and usage falls under the project's Google Cloud billing and terms. Newer Gemini models are often
 * served only from the "global" location, so that is the default.
 */
export function chatModelFromEnv(): BaseChatModel {
  if (!process.env.CHAT_MODEL) throw new Error("CHAT_MODEL is not set")
  return new ChatVertexAI({
    model: process.env.CHAT_MODEL,
    location: process.env.VERTEX_LOCATION ?? "global",
    platformType: "gcp"
  })
}

/** The production graph, configured from env. The Express service passes a PostgresSaver. */
export function graphFromEnv(checkpointer?: BaseCheckpointSaver) {
  const pool: db.Queryable = {
    query: async (text, params) => (await db.getPool()).query(text, params)
  }
  return buildGraph({
    model: chatModelFromEnv(),
    db: pool,
    embed: db.embed,
    mcp: directCaller(),
    monthlyBudget: Number(process.env.MONTHLY_TOKEN_BUDGET ?? 200_000),
    globalMonthlyBudget: Number(
      process.env.GLOBAL_MONTHLY_TOKEN_BUDGET ?? 2_000_000
    ),
    checkpointer,
    startupCheck: () => db.checkEmbeddingMeta(pool)
  })
}
