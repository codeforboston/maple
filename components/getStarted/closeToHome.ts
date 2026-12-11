import { useCallback } from "react"
import { useAsync } from "react-async-hook"
import { getMember } from "components/db/members"
import type { ProfileMember } from "components/db/profile"
import { BILL_FIELDS, BillRecord, PAGE, query } from "./hearings"

/**
 * What the guided sign-up can show a person once it knows where they live:
 * the bills their own legislators filed or signed on to, and the bills about
 * their city or town alone.
 */

/** A person's representative and senator, either of which can be unknown
 * (or a vacant seat). */
export type Seats = {
  representative: ProfileMember | null
  senator: ProfileMember | null
}

export type Role = keyof Seats
const ROLES: readonly Role[] = ["representative", "senator"]

/** One of a person's legislators on one bill: its lead sponsor, or one who
 * signed on. */
export type Yours = {
  role: Role
  name: string
  how: "sponsor" | "cosponsor"
}

/** The bills a legislator filed and signed on to, by id ("H1234"), as the
 * Legislature lists them on the legislator's record. */
type MemberBills = { sponsored: Set<string>; cosponsored: Set<string> }

/** Each legislator's lists, read once per session of the tour. */
const memberBills = new Map<string, Promise<MemberBills>>()

const loadMemberBills = (court: number, id: string) => {
  const key = `${court}/${id}`
  let loaded = memberBills.get(key)
  if (!loaded) {
    loaded = getMember(court, id).then(member => ({
      sponsored: new Set(member?.SponsoredBills ?? []),
      cosponsored: new Set(member?.CoSponsoredBills ?? [])
    }))
    // A failed read is not kept, so a later step can try again.
    loaded.catch(() => memberBills.delete(key))
    memberBills.set(key, loaded)
  }
  return loaded
}

/** Both legislators' lists, with their names. */
export type SeatBills = {
  [role in Role]: (MemberBills & { name: string }) | null
}

export async function loadSeatBills(
  court: number,
  seats: Seats
): Promise<SeatBills> {
  const [representative, senator] = await Promise.all(
    ROLES.map(async role => {
      const member = seats[role]
      return member
        ? { name: member.name, ...(await loadMemberBills(court, member.id)) }
        : null
    })
  )
  return { representative, senator }
}

/** Where a bill has the person's legislators: lead sponsor first, then
 * signed on, representative before senator. A legislator listed as both is
 * the sponsor. */
export const yoursOn = (seats: SeatBills | null, billId: string): Yours[] =>
  seats
    ? ROLES.flatMap(role => {
        const bills = seats[role]
        if (!bills) return []
        const how = bills.sponsored.has(billId)
          ? ("sponsor" as const)
          : bills.cosponsored.has(billId)
          ? ("cosponsor" as const)
          : null
        return how ? [{ role, name: bills.name, how }] : []
      }).sort((a, b) => (a.how === b.how ? 0 : a.how === "sponsor" ? -1 : 1))
    : []

/** The person's legislators' lists, loaded once they are known, and a
 * function that says where a bill has them. Until the lists arrive (and
 * where they cannot be read) it says nothing. */
export function useYours(court: number, seats?: Seats | null) {
  const loaded = useAsync(
    async () => (seats ? loadSeatBills(court, seats) : null),
    // By who they are, not by the object, which is new on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [court, seats?.representative?.id, seats?.senator?.id],
    // Nothing to read until the tour knows who they are.
    { executeOnMount: Boolean(seats) }
  )
  const result = seats ? loaded.result ?? null : null
  const yoursFor = useCallback(
    (billId: string) => yoursOn(result, billId),
    [result]
  )
  return {
    seatBills: result,
    yoursFor,
    loading: loaded.loading,
    failed: Boolean(seats && loaded.error)
  }
}

/**
 * The bills the person's legislators filed or signed on to, among those given
 * (such as the bills heard on an issue) if any are, or else among those MAPLE
 * files under the given topics (as the index spells them) if any are given:
 * by id, those a legislator of theirs filed first, then the most co-sponsored.
 * The bill search is asked for the lists' bills a page of ids at a time, for
 * their topics and co-sponsor counts only, so a legislator who signed on to a
 * thousand bills costs a few small answers.
 */
export async function rankSeatBills(
  court: number,
  seats: SeatBills,
  topics: string[] = [],
  within?: ReadonlySet<string>
): Promise<string[]> {
  const ids = Array.from(
    new Set(
      ROLES.flatMap(role => {
        const bills = seats[role]
        return bills ? [...bills.sponsored, ...bills.cosponsored] : []
      })
    )
  ).filter(id => !within || within.has(id))
  if (ids.length === 0) return []
  const onTopics =
    !within && topics.length
      ? ` && topics.lvl1:=[${topics.map(topic => `\`${topic}\``).join(",")}]`
      : ""
  const pages = Array.from({ length: Math.ceil(ids.length / PAGE) }, (_, i) =>
    ids.slice(i * PAGE, (i + 1) * PAGE)
  )
  const results = await query<{ number: string; cosponsorCount?: number }>(
    pages.map(page => ({
      collection: "bills",
      q: "*",
      filter_by: `court:=${court} && number:=[${page.join(",")}]${onTopics}`,
      per_page: PAGE,
      include_fields: "number,cosponsorCount"
    }))
  )
  const filed = (id: string) =>
    yoursOn(seats, id).some(yours => yours.how === "sponsor")
  return results
    .flatMap(result => (result.hits ?? []).map(hit => hit.document))
    .sort(
      (a, b) =>
        Number(filed(b.number)) - Number(filed(a.number)) ||
        (b.cosponsorCount ?? 0) - (a.cosponsorCount ?? 0) ||
        a.number.localeCompare(b.number, undefined, { numeric: true })
    )
    .map(bill => bill.number)
}

/** A town's name reduced to its letters, so that MassGIS's spelling
 * ("MANCHESTER-BY-THE-SEA") matches the Legislature's
 * ("Manchester-by-the-sea"). */
export const townKey = (name: string) =>
  name.toLowerCase().replace(/[^a-z]/g, "")

/** The Legislature's spelling of a town among those the bill search has, or
 * null where it has none: a town with no bills listed under it. */
export const matchTown = (spellings: string[], municipality: string) =>
  spellings.find(spelling => townKey(spelling) === townKey(municipality)) ??
  null

/** The small words a town's name keeps in lower case. */
const SMALL = new Set(["by", "the", "of"])

/** A town's name as people write it, from MassGIS's capitals: "NORTH
 * ATTLEBOROUGH" is North Attleborough, "MANCHESTER-BY-THE-SEA" is
 * Manchester-by-the-Sea. */
export const townName = (municipality: string) =>
  municipality
    .toLowerCase()
    .replace(/[a-z]+/g, (word, at: number) =>
      at > 0 && SMALL.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )

/** Whether a bill's title names the town as a government, as a town's own
 * petitions do: "authorizing the town of Acton to…", "the city of Newton". */
export const namesTown = (title: string, municipality: string) => {
  const name = municipality
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean)
    .join("[^a-z]+")
  return new RegExp(`\\b(?:city|town) of ${name}(?![a-z])`, "i").test(title)
}

/** As many towns as the bill search can name at once: Massachusetts has
 * 351. */
const TOWNS = 400

/** Town bills first that have a hearing still to come, then those people
 * have weighed in on, then the newest filed. */
export const byTownOrder = (now: number) => (a: BillRecord, b: BillRecord) => {
  const upcoming = (bill: BillRecord) =>
    bill.nextHearingAt && bill.nextHearingAt >= now ? 1 : 0
  return (
    upcoming(b) - upcoming(a) ||
    b.testimonyCount - a.testimonyCount ||
    b.number.localeCompare(a.number, undefined, { numeric: true })
  )
}

/**
 * The bills about one city or town alone, in a session: those the
 * Legislature lists under the town, and those whose title names it as a city
 * or town. Many are home rule petitions, a town's own request for a law that
 * applies only to it.
 *
 * The Legislature's list is most of it. Checked by hand against bills whose
 * titles name the town (Newton, Arlington, Haverhill, Worcester and Boston,
 * December 2026), it had 58 of 63; it missed a committee's new draft of a
 * town's petition, and a few bills about Boston that were not filed as
 * petitions. Its list also has bills about the town whose titles do not say
 * "town of" ("the town manager act of Arlington"). So the tour takes both.
 */
export async function listTownBills(
  court: number,
  municipality: string,
  now = Date.now()
): Promise<BillRecord[]> {
  const [towns] = await query<never>([
    {
      collection: "bills",
      q: "*",
      filter_by: `court:=${court}`,
      facet_by: "city",
      max_facet_values: TOWNS,
      per_page: 0
    }
  ])
  const spelling = matchTown(
    (
      towns.facet_counts?.find(facet => facet.field_name === "city")?.counts ??
      []
    ).map(({ value }) => value),
    municipality
  )
  const results = await query<BillRecord>([
    {
      collection: "bills",
      q: townName(municipality),
      query_by: "title",
      filter_by: `court:=${court}`,
      num_typos: 0,
      prefix: false,
      per_page: PAGE,
      include_fields: BILL_FIELDS
    },
    ...(spelling
      ? [
          {
            collection: "bills",
            q: "*",
            filter_by: `court:=${court} && city:=\`${spelling}\``,
            per_page: PAGE,
            include_fields: BILL_FIELDS
          }
        ]
      : [])
  ])
  const [titled, listed] = results.map(result =>
    (result.hits ?? []).map(hit => hit.document)
  )
  const bills = new Map<string, BillRecord>()
  for (const bill of [
    ...(listed ?? []),
    ...titled.filter(bill => namesTown(bill.title, municipality))
  ])
    bills.set(bill.number, bill)
  return Array.from(bills.values()).sort(byTownOrder(now))
}
