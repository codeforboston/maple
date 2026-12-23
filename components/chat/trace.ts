import type { TFunction } from "next-i18next"
import { formatBillNumber } from "./ChamberChip"
import type { Step, Turn } from "./turns"

/**
 * One line per lookup. `noMatch`: the finished answer cites none of the bills its searches
 * returned, so a search's rows are its nearest results, not finds.
 */
export function stepLabel(t: TFunction, s: Step, noMatch = false): string {
  const count = s.total ?? s.rows?.length ?? 0
  const query = String(s.args.query ?? "")
  const bill = s.args.billId ? formatBillNumber(String(s.args.billId)) : ""
  const name = String(s.args.name ?? "")
  const town = String(s.args.town ?? "")
  switch (s.name) {
    case "get_bill":
      return s.done
        ? t("steps.billStatusDone", { bill })
        : t("steps.billStatus", { bill })
    case "get_bill_hearings":
      return s.done
        ? t("steps.hearingsDone", { bill, count })
        : t("steps.hearings", { bill })
    case "get_bill_lobbying":
      return s.done
        ? t("steps.lobbyingDone", { bill })
        : t("steps.lobbying", { bill })
    case "get_bill_votes":
      return s.done
        ? t("steps.votesDone", { bill, count })
        : t("steps.votes", { bill })
    case "get_sponsored_bills":
      return s.done
        ? t("steps.sponsoredDone", { name, count })
        : t("steps.sponsored", { name })
    case "find_legislators":
      if (town)
        return s.done
          ? t("steps.legislatorsForDone", { town })
          : t("steps.legislatorsFor", { town })
      return s.done ? t("steps.legislatorsDone") : t("steps.legislators")
    case "search_bills":
      if (s.done && noMatch) return t("steps.searchedBillsNoMatch", { query })
      return s.done
        ? t("steps.searchedBills", { query, count })
        : t("steps.searchingBills", { query })
    case "search_testimony":
      if (s.done)
        return bill
          ? t("steps.readTestimonyOn", { bill, count })
          : t("steps.readTestimony", { count })
      return bill
        ? t("steps.readingTestimonyOn", { bill })
        : t("steps.readingTestimony")
    case "list_sponsors":
      return s.done ? t("steps.sponsorsDone") : t("steps.sponsors")
    case "search_my_past_chats":
      return s.done ? t("steps.pastChatsDone") : t("steps.pastChats")
    default:
      return s.done ? t("steps.lookedUp") : t("steps.lookingUp")
  }
}

/** What the turn looked at, for the collapsed trace line. Empty when no lookup finished. */
export function summaryOf(t: TFunction, turn: Turn): string {
  const testified = new Set(
    turn.steps
      .filter(s => s.name === "search_testimony")
      .flatMap(s => (s.rows ?? []).map(r => r.billId))
  )
  const parts = []
  // Search always returns its nearest rows, so a count above "No bills matched" reads as a find.
  if (turn.noResults) parts.push(t("summary.noBills"))
  else if (turn.seen.length)
    parts.push(t("summary.bills", { count: turn.seen.length }))
  if (testified.size)
    parts.push(t("summary.testimony", { count: testified.size }))
  const used = (name: string) => turn.steps.some(s => s.name === name && s.done)
  if (used("get_bill_hearings")) parts.push(t("summary.hearings"))
  if (used("get_bill_lobbying")) parts.push(t("summary.lobbying"))
  if (used("get_bill_votes")) parts.push(t("summary.votes"))
  if (used("find_legislators")) parts.push(t("summary.legislators"))
  if (used("search_my_past_chats")) parts.push(t("summary.pastChats"))
  return parts.join(", ")
}
