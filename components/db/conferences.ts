import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where
} from "firebase/firestore"
import { useEffect, useState } from "react"
import type { Conference } from "../../functions/src/conferences/types"
import {
  conferenceName,
  currentGeneralCourt,
  takesTestimony
} from "../../functions/src/shared"
import { firestore } from "../firebase"

export type { Conference } from "../../functions/src/conferences/types"

const conferences = (court: number) =>
  collection(firestore, `/generalCourts/${court}/conferences`)

export async function listConferences(court: number) {
  // Unordered: every caller sorts by activity.
  const snap = await getDocs(conferences(court))
  return snap.docs.map(d => d.data() as Conference)
}

/** The conferences still sitting, unordered. */
export async function listAppointedConferences(court: number) {
  const snap = await getDocs(
    query(conferences(court), where("status", "==", "appointed"))
  )
  return snap.docs.map(d => d.data() as Conference)
}

/** Read once a visit, as the navbar asks for them on every page. */
let takingTestimony: Promise<Conference[] | null> | undefined

/** The conferences taking testimony now, by name, for the navbar's
 * Conference Committees menu: undefined until they are in, and null where
 * they could not be read. */
export function useConferencesTakingTestimony() {
  const [conferences, setConferences] = useState<Conference[] | null>()
  useEffect(() => {
    let live = true
    takingTestimony ??= listAppointedConferences(currentGeneralCourt)
      .then(cs =>
        cs
          .filter(takesTestimony)
          .sort((a, b) => conferenceName(a).localeCompare(conferenceName(b)))
      )
      .catch(() => {
        // Asked again on the next page.
        takingTestimony = undefined
        return null
      })
    takingTestimony.then(cs => live && setConferences(cs))
    return () => {
      live = false
    }
  }, [])
  return conferences
}

export async function getConference(court: number, id: string) {
  const snap = await getDoc(doc(conferences(court), id))
  return snap.data() as Conference | undefined
}

/** A conference references its two bills; nothing on a bill points back. So
 * "is this bill in conference" is a query here, not a field there. */
export async function getConferenceForBill(court: number, billId: string) {
  // A bill id carries its chamber: S#### is a Senate bill, H#### a House bill.
  const field = billId.startsWith("S") ? "senateBillId" : "houseBillId"
  const snap = await getDocs(
    query(conferences(court), where(field, "==", billId), limit(1))
  )
  return snap.docs[0]?.data() as Conference | undefined
}

/** The conference a hearing belongs to, by the event document id
 * (`hearing-{EventId}`). Conference hearings carry no bill numbers, so this is
 * the only way from a hearing to its bills. */
export async function getConferenceForHearing(
  court: number,
  hearingId: string
) {
  const snap = await getDocs(
    query(
      conferences(court),
      where("hearingIds", "array-contains", hearingId),
      limit(1)
    )
  )
  return snap.docs[0]?.data() as Conference | undefined
}
