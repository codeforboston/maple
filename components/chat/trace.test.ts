import type { TFunction } from "next-i18next"
import messages from "../../public/locales/en/chat.json"
import { stepLabel, summaryOf } from "./trace"
import { toTurns, type AgUiMessage } from "./turns"

// Real chat.json strings, with {{var}} interpolation and the _one/_other plural keys.
const t = ((key: string, vars: Record<string, unknown> = {}) => {
  const find = (k: string) =>
    k.split(".").reduce((o: any, part) => o?.[part], messages)
  const plural =
    typeof vars.count === "number"
      ? find(`${key}_${vars.count === 1 ? "one" : "other"}`)
      : undefined
  const s = plural ?? find(key)
  return typeof s === "string"
    ? s.replace(/{{(\w+)}}/g, (_, v) => String(vars[v]))
    : key
}) as unknown as TFunction

const call = (id: string, name: string, args: object, result: unknown) =>
  [
    {
      id: `a-${id}`,
      role: "assistant",
      toolCalls: [{ id, function: { name, arguments: JSON.stringify(args) } }]
    },
    {
      id: `t-${id}`,
      role: "tool",
      toolCallId: id,
      content: JSON.stringify(result)
    }
  ] as AgUiMessage[]

const bill = (id: string) => ({ id, court: 194, title: `Bill ${id}` })

test("a turn that only checked past chats still gets a trace line", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "What did I ask you last week?" },
    ...call("c1", "search_my_past_chats", { query: "last week" }, []),
    { id: "a1", role: "assistant", content: "You asked about rent." }
  ])
  expect(summaryOf(t, turn)).toBe("your past chats")
  expect(stepLabel(t, turn.steps[0])).toBe("Checked your past chats")
})

test("past chats are listed after the bills the turn looked at", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "That rent bill from before?" },
    ...call("c1", "search_my_past_chats", { query: "rent" }, []),
    ...call("c2", "search_bills", { query: "rent" }, [bill("H1")]),
    { id: "a1", role: "assistant", content: "See [H.1](/bills/194/H1)." }
  ])
  expect(summaryOf(t, turn)).toBe("1 bill looked at, your past chats")
})

test("no bill count above the no-match note: search returns its nearest rows either way", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "What is H.9999?" },
    ...call("c1", "search_bills", { query: "H.9999" }, [
      bill("H1"),
      bill("H2")
    ]),
    { id: "a1", role: "assistant", content: "I couldn't find H.9999." }
  ])
  expect(turn.noResults).toBe(true)
  expect(summaryOf(t, turn)).toBe("no matching bills")
  expect(stepLabel(t, turn.steps[0], turn.noResults)).toBe(
    "Searched bills for “H.9999” · none matched; closest results listed"
  )
})

test("a search whose bills the answer cites keeps its count", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "rent?" },
    ...call("c1", "search_bills", { query: "rent" }, [bill("H1"), bill("H2")]),
    { id: "a1", role: "assistant", content: "See [H.1](/bills/194/H1)." }
  ])
  expect(summaryOf(t, turn)).toBe("2 bills looked at")
  expect(stepLabel(t, turn.steps[0], turn.noResults)).toBe(
    "Searched bills for “rent” · 2 found"
  )
})
