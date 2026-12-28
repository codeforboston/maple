import { toTurns, type AgUiMessage } from "./turns"

const bill = (id: string) => ({
  id,
  court: 192,
  title: `Bill ${id}`,
  primarySponsor: null,
  committee: null,
  testimonyCounts: { support: 0, oppose: 0, neutral: 0 }
})

const search = (callId: string, rows: unknown[]): AgUiMessage[] => [
  {
    id: `a-${callId}`,
    role: "assistant",
    toolCalls: [
      {
        id: callId,
        function: { name: "search_bills", arguments: '{"query":"rent"}' }
      }
    ]
  },
  {
    id: `t-${callId}`,
    role: "tool",
    toolCallId: callId,
    content: JSON.stringify(rows)
  }
]

test("cards: only cited bills, in citation order, including ones found in an earlier turn", () => {
  const turns = toTurns([
    { id: "u1", role: "user", content: "rent?" },
    ...search("c1", [bill("H1"), bill("H1440"), bill("S886")]),
    { id: "a1", role: "assistant", content: "See [H.1440](/bills/192/H1440)." },
    { id: "u2", role: "user", content: "senate version?" },
    ...search("c2", [bill("S889")]),
    {
      id: "a2",
      role: "assistant",
      content: "[S.889](/bills/192/S889) and [S.886](/bills/192/S886)."
    }
  ])
  expect(turns[0].bills.map(b => b.id)).toEqual(["H1440"]) // not H1, whose key is a prefix
  expect(turns[1].bills.map(b => b.id)).toEqual(["S889", "S886"])
  expect(turns[1].steps[0]).toMatchObject({
    name: "search_bills",
    done: true,
    args: { query: "rent" }
  })
})

test("no results: searched, answered, cited nothing", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "bike lanes?" },
    ...search("c1", [bill("H9")]),
    {
      id: "a1",
      role: "assistant",
      content: "I couldn't find bills about that."
    }
  ])
  expect(turn.noResults).toBe(true)
  expect(turn.bills).toEqual([])
})

test("a tool still running has no rows yet", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "rent?" },
    search("c1", [])[0]
  ])
  expect(turn.steps[0].done).toBe(false)
  expect(turn.noResults).toBe(false)
})

test("cards also come from get_bill and get_sponsored_bills, whose rows sit under `bills`; roll calls are rows but not cards", () => {
  const call = (
    callId: string,
    name: string,
    result: unknown
  ): AgUiMessage[] => [
    {
      id: `a-${callId}`,
      role: "assistant",
      toolCalls: [
        { id: callId, function: { name, arguments: '{"billId":"S333"}' } }
      ]
    },
    {
      id: `t-${callId}`,
      role: "tool",
      toolCallId: callId,
      content: JSON.stringify(result)
    }
  ]
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "did the phones bill pass?" },
    ...call("c1", "get_bill", {
      bills: [bill("S333"), bill("S2581")],
      currentVersion: "S2581",
      conference: { name: "Phone-Free Schools" }
    }),
    ...call("c2", "get_bill_lobbying", { billId: "S2581", filingCount: 4 }),
    ...call("c3", "get_bill_votes", {
      billId: "S2581",
      total: 30,
      shown: 2,
      rollCalls: [{ rollCallNumber: 1 }, { rollCallNumber: 2 }]
    }),
    {
      id: "a1",
      role: "assistant",
      content: "[S.333](/bills/192/S333) became [S.2581](/bills/192/S2581)."
    }
  ])
  expect(turn.bills.map(b => b.id)).toEqual(["S333", "S2581"])
  expect(turn.steps.map(s => [s.name, s.rows?.length, s.total])).toEqual([
    ["get_bill", 2, undefined],
    ["get_bill_lobbying", undefined, undefined],
    // Roll calls are rows too, with the full count beside the 20 read in full,
    // but never cards.
    ["get_bill_votes", 2, 30]
  ])
  expect(turn.noResults).toBe(false)
})

test("bills sorted by testimony count become cards", () => {
  const [turn] = toTurns([
    { id: "u1", role: "user", content: "which bills have the most testimony?" },
    {
      id: "a1",
      role: "assistant",
      toolCalls: [
        {
          id: "c1",
          function: { name: "list_bills_by_testimony", arguments: "{}" }
        }
      ]
    },
    {
      id: "t1",
      role: "tool",
      toolCallId: "c1",
      content: JSON.stringify({
        total: 40,
        shown: 2,
        bills: [bill("H4746"), bill("S22")]
      })
    },
    {
      id: "a2",
      role: "assistant",
      content: "[H.4746](/bills/192/H4746) leads."
    }
  ])
  expect(turn.bills.map(b => b.id)).toEqual(["H4746"])
})
