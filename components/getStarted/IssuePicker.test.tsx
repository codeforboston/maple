import "@testing-library/jest-dom"
import { fireEvent, render, screen, within } from "@testing-library/react"
import { TOPIC_KEYS } from "components/homepage/topicSubtopics"
import { listIssueHearings, TourHearing } from "./hearings"
import IssuePicker from "./IssuePicker"
import { ISSUES, isIssue, issueOf, issuesOn } from "./issues"

// The hearings come from the search server; the rest of the file is used
// as it is.
jest.mock("./hearings", () => ({
  ...jest.requireActual("./hearings"),
  listIssueHearings: jest.fn()
}))
jest.mock("components/hearing/hearing", () => ({}))
jest.mock("next-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en" },
    // A key as itself; with values to fill in, "key(value,value)".
    t: (key: string, opts?: Record<string, unknown>) =>
      opts
        ? `${key}(${Object.values(opts)
            .map(value => (value instanceof Date ? "date" : value))
            .join(",")})`
        : key
  })
}))

const day = 24 * 60 * 60 * 1000

const hearing = (
  id: number,
  bills: number,
  over: Partial<TourHearing> = {}
): TourHearing => ({
  id,
  court: 194,
  startsAt: Date.UTC(2025, 5, 4, 15) + id,
  committee: "Joint Committee on Tests",
  committeeCode: "J28",
  label: `Hearing ${id}`,
  billIds: Array.from({ length: bills }, (_, i) => `H${id}${i}`),
  hasVideo: true,
  ...over
})

const picker = (props: Partial<Parameters<typeof IssuePicker>[0]> = {}) => {
  const on = { onIssue: jest.fn(), onHearing: jest.fn(), onSearch: jest.fn() }
  render(<IssuePicker topic={null} issue={null} {...on} {...props} />)
  return on
}

const names = () =>
  screen.getAllByRole("button").map(button => button.textContent)

beforeEach(() =>
  jest
    .mocked(listIssueHearings)
    .mockReset()
    .mockResolvedValue({ own: [], also: [] })
)

describe("the issues", () => {
  it("each have one key, a topic of the homepage's, and a committee", () => {
    expect(new Set(ISSUES.map(issue => issue.key)).size).toBe(ISSUES.length)
    for (const issue of ISSUES) {
      expect(TOPIC_KEYS).toContain(issue.topic)
      expect(issue.committees.length).toBeGreaterThan(0)
      expect(issue.key).toMatch(/^[a-z]+(-[a-z]+)*$/)
    }
    // Every topic has issues, and every issue is under one topic.
    expect(TOPIC_KEYS.flatMap(issuesOn)).toHaveLength(ISSUES.length)
    for (const topic of TOPIC_KEYS)
      expect(issuesOn(topic).length).toBeGreaterThan(0)
  })

  it("give a committee to one issue only, and list no hearing twice", () => {
    const committees = ISSUES.flatMap(issue => issue.committees)
    expect(new Set(committees).size).toBe(committees.length)
    for (const issue of ISSUES) {
      const also: readonly number[] = issueOf(issue.key).also ?? []
      expect(new Set(also).size).toBe(also.length)
    }
  })

  it("all have a name in the tour's text", () => {
    const text = jest.requireActual("../../public/locales/en/getStarted.json")
    expect(Object.keys(text.issues).sort()).toEqual(
      ISSUES.map(issue => issue.key).sort()
    )
  })

  it("are known by their keys", () => {
    expect(isIssue("housing")).toBe(true)
    expect(isIssue("weather")).toBe(false)
    expect(isIssue(undefined)).toBe(false)
  })
})

describe("IssuePicker", () => {
  it("lists every issue under the homepage's topics", () => {
    const { onIssue } = picker()
    expect(
      screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent)
    ).toEqual(TOPIC_KEYS.map(key => `topics.${key}`))
    expect(names()).toEqual(
      TOPIC_KEYS.flatMap(issuesOn).map(issue => `issues.${issue.key}`)
    )
    fireEvent.click(screen.getByRole("button", { name: "issues.technology" }))
    expect(onIssue).toHaveBeenCalledWith("technology")
    expect(listIssueHearings).not.toHaveBeenCalled()
  })

  it("lists a link's topic alone at first, with the rest a tap away", () => {
    picker({ topic: "climate" })
    expect(names()).toEqual([
      ...issuesOn("climate").map(issue => `issues.${issue.key}`),
      "issue.everyTopic"
    ])
    fireEvent.click(screen.getByRole("button", { name: "issue.everyTopic" }))
    expect(names()).toHaveLength(ISSUES.length)
  })

  it("lists an issue's hearings as its parts, the largest first", async () => {
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: [hearing(1, 2), hearing(2, 9), hearing(3, 5, { hasVideo: false })],
      also: []
    })
    const { onHearing } = picker({ issue: "housing" })
    expect(listIssueHearings).toHaveBeenCalledWith(issueOf("housing"), 194)
    expect(
      await screen.findByText("issue.lead(1,Joint Committee on Tests)")
    ).toBeInTheDocument()
    expect(
      screen.getByRole("heading", { level: 3, name: "issues.housing" })
    ).toBeInTheDocument()
    const parts = screen.getAllByRole("listitem")
    expect(parts.map(part => part.querySelector(".name")?.textContent)).toEqual(
      ["issue.all(issues.housing)", "Hearing 2", "Hearing 3", "Hearing 1"]
    )
    // Every bill once, and how many hearings.
    expect(parts[0]).toHaveTextContent("issue.allFacts(16,3)")
    expect(parts[1]).toHaveTextContent("issue.heard(9,date(date)) issue.video")
    expect(parts[2]).not.toHaveTextContent("issue.video")
    fireEvent.click(within(parts[1]).getByRole("button"))
    expect(onHearing).toHaveBeenCalledWith(2)
    fireEvent.click(within(parts[0]).getByRole("button"))
    expect(onHearing).toHaveBeenCalledWith("all")
  })

  it("lists a committee's main hearings first, and the rest on request", async () => {
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: Array.from({ length: 9 }, (_, i) => hearing(i + 1, 20 - i)),
      also: []
    })
    picker({ issue: "housing" })
    await screen.findByText("Hearing 1")
    // The six largest, and everything heard.
    expect(screen.getAllByRole("listitem")).toHaveLength(7)
    expect(screen.queryByText("Hearing 7")).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "issue.more(3)" }))
    expect(screen.getAllByRole("listitem")).toHaveLength(10)
    expect(screen.queryByText("issue.more(3)")).not.toBeInTheDocument()
  })

  it("names the committee of a hearing another committee held", async () => {
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: [hearing(1, 4)],
      also: [
        hearing(5366, 42, {
          committee: "Joint Committee on Money",
          committeeCode: "J26",
          label: "Housing"
        })
      ]
    })
    const { onHearing } = picker({ issue: "housing" })
    expect(
      await screen.findByRole("heading", { level: 4, name: "issue.also" })
    ).toBeInTheDocument()
    const parts = screen.getAllByRole("listitem")
    // One hearing of its own is not also offered as "everything".
    expect(parts).toHaveLength(2)
    expect(parts[1]).toHaveTextContent("Joint Committee on Money")
    expect(parts[0]).not.toHaveTextContent("Joint Committee on Tests")
    fireEvent.click(within(parts[1]).getByRole("button"))
    expect(onHearing).toHaveBeenCalledWith(5366)
  })

  it("says when a hearing is still to come, and names one left untitled", async () => {
    jest.mocked(listIssueHearings).mockResolvedValue({
      own: [hearing(1, 1, { startsAt: Date.now() + day, label: "" })],
      also: []
    })
    picker({ issue: "housing" })
    expect(await screen.findByText("issue.unnamed")).toBeInTheDocument()
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "issue.upcoming(1,date(date))"
    )
  })

  it("says so when an issue has had no hearings, or they do not load", async () => {
    const { onIssue, onSearch } = picker({ issue: "arts" })
    expect(await screen.findByText("issue.none")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "issue.search" }))
    expect(onSearch).toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "issue.change" }))
    expect(onIssue).toHaveBeenCalledWith(null)
  })

  it("says so when the hearings do not load", async () => {
    jest.mocked(listIssueHearings).mockRejectedValue(new Error("offline"))
    picker({ issue: "arts" })
    expect(await screen.findByRole("alert")).toHaveTextContent("issue.failed")
    expect(
      screen.getByRole("button", { name: "issue.search" })
    ).toBeInTheDocument()
  })
})
