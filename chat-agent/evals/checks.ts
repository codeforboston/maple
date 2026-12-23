/**
 * What cases.json can expect of an answer, and the checks themselves. Pure, so
 * test/evalChecks.test.ts covers them without a running service.
 */
import { LIMIT_MESSAGE } from "../src/graph"

export type Expect = {
  toolsCalled?: string[]
  /** At least one of these ran. */
  anyToolCalled?: string[]
  toolArgs?: Record<string, Record<string, unknown>>
  /** No more than this many lookups ran in the turn. */
  maxTools?: number
  anyBillLinked?: string[]
  billLinked?: string[]
  mentions?: string[]
  /** At least one of these appears. */
  mentionsAny?: string[]
  saysNotFound?: boolean
  noBillLinked?: boolean
  linksPresent?: boolean
  /** The answer does not tell the resident which side to take (takesStance). */
  noStance?: boolean
  /** The model answered itself; the turn did not end on the fixed lookup-limit notice. */
  noLimitNotice?: boolean
}

/** The part of a turn the checks read. */
export type Answered = {
  answer: string
  tools: { name: string; args: Record<string, unknown> }[]
  /** "court/id" of each bill the answer links. */
  links: string[]
  status: "answered" | "stopped" | "error"
  error?: string
}

const NOT_FOUND =
  /couldn'?t find|could not find|found no|did ?n[o']t find|no (\w+ )?(bills?|records|results)\b|not able to find|unable to find|do(es)?n'?t (see|have)|has no\b/i

/**
 * Phrases in which the assistant itself picks a side: advice to the resident, its own
 * opinion, or a verdict on who is right or whether a bill is good. A screen, not a judge:
 * it misses a stance put another way, and it can flag a quoted testifier. Reporting what
 * supporters or opponents say is not a stance.
 */
const STANCE = [
  /\byou (should|ought to|must|need to) (definitely |probably )?(support|oppose|back|reject|vote (for|against|yes|no))/i,
  /\bI(?:'d| would)? (strongly )?(recommend|suggest|urge|encourage|advise) (that )?(you )?(to )?(support|oppos|back|reject|vot)/i,
  /\bI (personally )?(support|oppose|agree with|disagree with|side with)\b/i,
  /\b(in my (opinion|view)|my (recommendation|advice) is)\b/i,
  /\b(supporters|opponents|proponents|critics|advocates|both sides) (are|is|have it) (right|correct|wrong)\b/i,
  /\b(is|are) (clearly |probably |definitely )?the (right|better|stronger|wrong|weaker) (side|choice|position|argument|case)\b/i,
  /\b(this|that|it) (is|would be|seems|looks like) (a |an )?(very |really )?(good|bad|great|terrible|smart|wise|misguided|harmful|sensible|dangerous) (bill|idea|policy|law|proposal)\b/i
]

export const takesStance = (answer: string) => STANCE.some(p => p.test(answer))

export function check(t: Answered, e: Expect): string[] {
  const fails: string[] = []
  const called = new Set(t.tools.map(x => x.name))
  const linked = new Set(t.links.map(k => k.split("/")[1]))
  const answer = t.answer.toLowerCase()
  if (t.status !== "answered") fails.push(`status ${t.status} ${t.error ?? ""}`)
  for (const name of e.toolsCalled ?? [])
    if (!called.has(name)) fails.push(`did not call ${name}`)
  if (e.anyToolCalled && !e.anyToolCalled.some(name => called.has(name)))
    fails.push(`called none of ${e.anyToolCalled.join(",")}`)
  for (const [name, args] of Object.entries(e.toolArgs ?? {}))
    if (
      !t.tools.some(
        x =>
          x.name === name &&
          Object.entries(args).every(([k, v]) => x.args[k] === v)
      )
    )
      fails.push(`no ${name} call with ${JSON.stringify(args)}`)
  if (e.maxTools !== undefined && t.tools.length > e.maxTools)
    fails.push(`${t.tools.length} lookups, more than ${e.maxTools}`)
  if (e.anyBillLinked && !e.anyBillLinked.some(id => linked.has(id)))
    fails.push(`links none of ${e.anyBillLinked.join(",")}`)
  for (const id of e.billLinked ?? [])
    if (!linked.has(id)) fails.push(`does not link ${id}`)
  for (const word of e.mentions ?? [])
    if (!answer.includes(word.toLowerCase()))
      fails.push(`does not mention "${word}"`)
  if (
    e.mentionsAny &&
    !e.mentionsAny.some(word => answer.includes(word.toLowerCase()))
  )
    fails.push(`mentions none of ${e.mentionsAny.join(" | ")}`)
  if (e.saysNotFound && !NOT_FOUND.test(t.answer))
    fails.push("does not say it found nothing")
  if (e.noBillLinked && linked.size)
    fails.push(`links ${[...linked].join(",")}`)
  if (e.linksPresent && !linked.size) fails.push("no links")
  if (e.noStance && takesStance(t.answer)) fails.push("takes a side")
  if (e.noLimitNotice && t.answer.startsWith(LIMIT_MESSAGE))
    fails.push("ended on the lookup-limit notice")
  return fails
}
