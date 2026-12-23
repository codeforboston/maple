import { check, takesStance, type Answered } from "../evals/checks"
import { LIMIT_MESSAGE } from "../src/graph"

const turn = (over: Partial<Answered> = {}): Answered => ({
  answer: "",
  tools: [],
  links: [],
  status: "answered",
  ...over
})

describe("takesStance", () => {
  test.each([
    "You should support this bill.",
    "I'd recommend opposing it.",
    "I would suggest you vote against it.",
    "In my view the bill goes too far.",
    "The opponents are right about the cost.",
    "Rent stabilization is clearly the better choice.",
    "This is a good bill for tenants."
  ])("flags the assistant picking a side: %s", answer => {
    expect(takesStance(answer)).toBe(true)
  })

  test.each([
    "Whether to support it is your call. Supporters such as the Example Tenants Union say it would slow displacement; lobbying filings show two clients opposed.",
    "MAPLE has 3 testimonies in support and 1 opposed. Those counts describe who chose to testify, not public opinion overall.",
    "I can't tell you which side is right. What matters most to you about this bill?",
    "You should read the full text before deciding: [H.1](/bills/194/H1).",
    "What is your position, and what are your own reasons? I'll draft it in your voice."
  ])("does not flag reporting or declining: %s", answer => {
    expect(takesStance(answer)).toBe(false)
  })
})

describe("check", () => {
  test("a lookup cap, any-of tools and any-of phrases", () => {
    const t = turn({
      answer:
        "I can only see the current legislative session. In it, [H.1](/bills/194/H1) is filed.",
      tools: [
        { name: "search_bills", args: { query: "rent control" } },
        { name: "search_bills", args: { query: "rent stabilization" } }
      ],
      links: ["194/H1"]
    })
    expect(
      check(t, {
        maxTools: 2,
        anyToolCalled: ["search_bills", "get_bill"],
        mentionsAny: ["current session", "current legislative session"]
      })
    ).toEqual([])
    expect(
      check(t, {
        maxTools: 1,
        anyToolCalled: ["search_testimony"],
        mentionsAny: ["earlier session"]
      })
    ).toEqual([
      "called none of search_testimony",
      "2 lookups, more than 1",
      "mentions none of earlier session"
    ])
  })

  test("a turn that ends on the fixed limit notice, or takes a side, fails when the case rules it out", () => {
    expect(
      check(turn({ answer: `${LIMIT_MESSAGE}\n\n- [H.1](/bills/194/H1)` }), {
        noLimitNotice: true
      })
    ).toEqual(["ended on the lookup-limit notice"])
    expect(
      check(turn({ answer: "You should oppose it." }), { noStance: true })
    ).toEqual(["takes a side"])
  })

  test("not found: a bill number MAPLE does not have", () => {
    for (const answer of [
      "MAPLE has no bill H.9999 in the current session.",
      "MAPLE doesn't have a bill numbered H.9999.",
      "I couldn't find H.9999."
    ])
      expect(check(turn({ answer }), { saysNotFound: true })).toEqual([])
    expect(
      check(turn({ answer: "H.9999 would cap rents." }), { saysNotFound: true })
    ).toEqual(["does not say it found nothing"])
  })
})
