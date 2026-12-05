import type { TopicKey } from "components/homepage/TopicChips"

/**
 * An issue a person can choose in the guided sign-up, and where its bills
 * are heard.
 *
 * The Legislature sorts its own bills by subject: each goes to a committee,
 * and the committee hears related bills together, a hearing at a time. The
 * tour borrows both. An issue is what one committee (or two) works on, and
 * the parts of an issue are that committee's hearings, under the committee's
 * own name for each.
 */
export type Issue = {
  /** Kept in the tour's address (?issue=housing) and the key of its name in
   * getStarted.json. */
  key: string
  /** The homepage topic the issue is listed under. */
  topic: TopicKey
  /** The codes of the committees that hear the issue's bills, as the
   * Legislature writes them. */
  committees: readonly string[]
  /** Hearings other committees held on the issue, by the Legislature's
   * number for each. */
  also?: readonly number[]
}

/**
 * The issues, in the order the tour lists them under each topic.
 *
 * Which committee is which issue is a matter of reading the committee's name,
 * and the names of the issues are plain words for those. The hearings under
 * "also" are an editorial pick: hearings another committee held whose own
 * title names the issue (the Revenue committee's hearing titled "Housing",
 * the hearing on the initiative petition to limit rent increases). They were
 * read from the hearings of the 2025-2026 session and need reading again for
 * each new one, as do the committees' codes if the Legislature renames a
 * committee (as it did Elder Affairs, now Aging and Independence).
 */
export const ISSUES = [
  // Housing, Transit & Community
  {
    key: "housing",
    topic: "housing",
    committees: ["J28"],
    also: [5366, 5291, 5297, 5282, 5372, 5598, 5597]
  },
  {
    key: "transportation",
    topic: "housing",
    committees: ["J27"],
    also: [5175, 5427, 5187, 5436, 5416]
  },
  { key: "arts", topic: "housing", committees: ["J30"] },
  // Healthcare & Human Services
  {
    key: "public-health",
    topic: "health",
    committees: ["J16"],
    also: [5299, 5147, 5357, 5478, 5165]
  },
  {
    key: "health-costs",
    topic: "health",
    committees: ["J24"],
    also: [5146, 5213, 5283, 5402, 5392, 5374, 5417, 5439]
  },
  {
    key: "mental-health",
    topic: "health",
    committees: ["J18"],
    also: [5352]
  },
  { key: "older-adults", topic: "health", committees: ["J44", "J46"] },
  { key: "veterans", topic: "health", committees: ["J31"] },
  // Education, Youth & Families
  { key: "schools", topic: "education", committees: ["J14"] },
  { key: "colleges", topic: "education", committees: ["J29"] },
  {
    key: "families",
    topic: "education",
    committees: ["J13"],
    also: [5369]
  },
  // Climate, Energy & Environment
  { key: "energy", topic: "climate", committees: ["J37"], also: [5344] },
  {
    key: "environment",
    topic: "climate",
    committees: ["J21"],
    also: [5262, 5601]
  },
  { key: "farming", topic: "climate", committees: ["J45", "J38"] },
  // Government, Rights & Safety
  {
    key: "elections",
    topic: "democracy",
    committees: ["J15"],
    also: [5603, 5632]
  },
  { key: "courts", topic: "democracy", committees: ["J19"] },
  { key: "public-safety", topic: "democracy", committees: ["J22"] },
  {
    key: "state-government",
    topic: "democracy",
    committees: ["J25"],
    also: [5590]
  },
  { key: "local-government", topic: "democracy", committees: ["J10"] },
  { key: "public-employees", topic: "democracy", committees: ["J23"] },
  { key: "emergencies", topic: "democracy", committees: ["J52"] },
  // Work, Money, Business & Tech
  { key: "jobs", topic: "work", committees: ["J43"] },
  { key: "taxes", topic: "work", committees: ["J26"], also: [5631] },
  {
    key: "technology",
    topic: "work",
    committees: ["J33"],
    also: [5281, 5395]
  },
  { key: "economy", topic: "work", committees: ["J12"] },
  { key: "consumers", topic: "work", committees: ["J17"] },
  { key: "insurance", topic: "work", committees: ["J11"] },
  { key: "cannabis", topic: "work", committees: ["J50"], also: [5602] },
  { key: "small-business", topic: "work", committees: ["J47"] }
] as const satisfies readonly Issue[]

export type IssueKey = (typeof ISSUES)[number]["key"]

export const isIssue = (value: unknown): value is IssueKey =>
  ISSUES.some(issue => issue.key === value)

/** The issue of a key. */
export const issueOf = (key: IssueKey): Issue =>
  ISSUES.find(issue => issue.key === key)!

/** A topic's issues, in the order the tour lists them. */
export const issuesOn = (topic: TopicKey): Issue[] =>
  ISSUES.filter(issue => issue.topic === topic)
