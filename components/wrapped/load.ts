import { loadLandingAndRail } from "components/conference/load"
import type { WrappedConference } from "./types"

/** How long the page waits on the conferences before going without them. */
const CONFERENCE_WAIT_MS = 8000

/** The court's conference committees as the conference pages list them, or
 * null where they can't be loaded in time: the page then leaves out its
 * conference section rather than failing. */
export async function loadWrappedConferences(
  court: number
): Promise<WrappedConference[] | null> {
  const load = loadLandingAndRail(court).then(({ conferences }) =>
    conferences.map(c => ({
      id: c.id,
      court: c.court,
      name: c.name ?? c.title,
      status: c.status
    }))
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => resolve(null), CONFERENCE_WAIT_MS)
  })
  try {
    return await Promise.race([load, timeout])
  } catch (e) {
    console.error("Wrapped: could not load conferences", e)
    return null
  } finally {
    clearTimeout(timer)
  }
}
