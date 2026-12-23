import type { ChatBill } from "./BillRecord"

/** The AG-UI message fields the chat reads (user, assistant with tool calls, tool results). */
export type AgUiMessage = {
  id: string
  role: string
  content?: unknown
  toolCalls?: { id: string; function: { name: string; arguments: string } }[]
  toolCallId?: string
}

export type Step = {
  name: string
  args: Record<string, unknown>
  /** Parsed JSON rows once the tool has returned (an array, or an object's `bills` or `rollCalls`); undefined while it runs or if it returned text. */
  rows?: any[]
  /** How many the tool found when it returned only some of them (its `total`). */
  total?: number
  done: boolean
}

/** Tools whose rows are bills, so their results can become cards. */
export const BILL_TOOLS = new Set([
  "search_bills",
  "get_bill",
  "get_sponsored_bills"
])

/** A tool result's rows: the array itself, or the `bills` or `rollCalls` an object lists. */
const rowsOf = (parsed: unknown): any[] | undefined => {
  if (Array.isArray(parsed)) return parsed
  const o = parsed as { bills?: unknown; rollCalls?: unknown } | undefined
  if (Array.isArray(o?.bills)) return o!.bills as any[]
  if (Array.isArray(o?.rollCalls)) return o!.rollCalls as any[]
  return undefined
}

const totalOf = (parsed: unknown): number | undefined => {
  const total = (parsed as { total?: unknown } | undefined)?.total
  return typeof total === "number" ? total : undefined
}

export type Turn = {
  id: string
  question: string
  steps: Step[]
  answer: string
  /** Bills the answer links to, from this or an earlier turn's bill results (BILL_TOOLS): cards come from tool results, never model text. */
  bills: ChatBill[]
  /** Every bill this turn's steps returned, as "court/id": the one count the summary line and the cards' heading share. */
  seen: string[]
  /** Searched for bills but the answer cites none. */
  noResults: boolean
}

const text = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
    ? content.map(p => (typeof p?.text === "string" ? p.text : "")).join("")
    : ""

const parse = <T>(s: string, fallback: T): T => {
  try {
    return JSON.parse(s)
  } catch {
    return fallback
  }
}

export function toTurns(messages: AgUiMessage[]): Turn[] {
  const results = new Map(
    messages
      .filter(m => m.role === "tool" && m.toolCallId)
      .map(m => [m.toolCallId!, text(m.content)])
  )
  const turns: Turn[] = []
  for (const m of messages) {
    if (m.role === "user") {
      turns.push({
        id: m.id,
        question: text(m.content),
        steps: [],
        answer: "",
        bills: [],
        seen: [],
        noResults: false
      })
      continue
    }
    const turn = turns.at(-1)
    if (!turn || m.role !== "assistant") continue
    for (const tc of m.toolCalls ?? []) {
      const result = results.get(tc.id)
      const rows =
        result === undefined ? undefined : parse<unknown>(result, undefined)
      turn.steps.push({
        name: tc.function.name,
        args: parse(tc.function.arguments, {}),
        rows: rowsOf(rows),
        total: totalOf(rows),
        done: result !== undefined
      })
    }
    const said = text(m.content)
    if (said) turn.answer = said
  }

  // A follow-up may cite bills found in an earlier turn, so cards draw on every result so far.
  const known = new Map<string, ChatBill>()
  for (const turn of turns) {
    const seen = new Set<string>()
    for (const b of turn.steps
      .filter(s => BILL_TOOLS.has(s.name))
      .flatMap(s => (s.rows ?? []) as ChatBill[])) {
      if (typeof b?.id !== "string") continue
      known.set(`${b.court}/${b.id}`, b)
      seen.add(`${b.court}/${b.id}`)
    }
    turn.seen = [...seen]
    // Match through the markdown link's ")" so 192/H1 doesn't match inside 192/H1440; order as cited.
    const at = (key: string) => turn.answer.indexOf(`/bills/${key})`)
    turn.bills = [...known.entries()]
      .filter(([key]) => at(key) >= 0)
      .sort(([a], [b]) => at(a) - at(b))
      .map(([, b]) => b)
    // Vector search always returns its top rows, so "nothing matched" means the answer cites none of them.
    const searched = turn.steps.some(s => s.name === "search_bills" && s.done)
    turn.noResults = searched && turn.answer !== "" && turn.bills.length === 0
  }
  return turns
}
