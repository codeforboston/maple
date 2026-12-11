import type { SessionLawData } from "../types"
import data194 from "./194.json"

const byCourt: Record<number, SessionLawData> = {
  194: data194 as SessionLawData
}

/** The courts that have a Wrapped page. */
export const wrappedCourts = Object.keys(byCourt).map(Number)

/** A session's laws, or null for a court the page doesn't cover. */
export const sessionLawData = (court: number): SessionLawData | null =>
  byCourt[court] ?? null
