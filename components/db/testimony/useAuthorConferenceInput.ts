import {
  collectionGroup,
  doc,
  getDoc,
  onSnapshot,
  query,
  where
} from "firebase/firestore"
import { useEffect, useState } from "react"
import { firestore } from "../../firebase"
import { ConferenceTestimony } from "./types"

type State = {
  /** The author's input and cosigns, newest first. */
  items: ConferenceTestimony[]
  /** The inputs the author's cosigns cosign, by id. */
  parents: Map<string, ConferenceTestimony>
  loading: boolean
  error?: Error
}

const empty = { items: [], parents: new Map() }

/** An author's input on every conference, with the inputs their cosigns
 * cosign, which is how a cosign's card names its parent.
 * Uses the (authorUid, conferenceId) index. An author files once per
 * conference, plus cosigns, so this is read whole and ordered in memory: the
 * inequality orders the query by conferenceId. */
export function useAuthorConferenceInput(uid: string) {
  const [state, setState] = useState<State>({ ...empty, loading: true })

  useEffect(() => {
    let current = true
    // Each parent is read once while the profile is open, however often the
    // author's input changes under it.
    const read = new Map<string, Promise<ConferenceTestimony | undefined>>()
    const parentOf = (x: ConferenceTestimony) => {
      const path = `users/${x.cosignOfAuthorUid}/publishedTestimony/${x.cosignOfId}`
      if (!read.has(path))
        read.set(
          path,
          getDoc(doc(firestore, path)).then(
            s => s.data() as ConferenceTestimony | undefined
          )
        )
      return read.get(path)!
    }

    const unsubscribe = onSnapshot(
      query(
        collectionGroup(firestore, "publishedTestimony"),
        where("authorUid", "==", uid),
        where("conferenceId", "!=", null)
      ),
      {
        next: async snapshot => {
          const items = snapshot.docs
            .map(d => d.data() as ConferenceTestimony)
            .sort((a, b) => b.publishedAt.toMillis() - a.publishedAt.toMillis())
          const found = await Promise.all(
            items.filter(x => x.cosignOfId && x.cosignOfAuthorUid).map(parentOf)
          )
          const parents = new Map(
            found.flatMap(p => (p ? [[p.id, p] as const] : []))
          )
          if (current) setState({ items, parents, loading: false })
        },
        error: error => {
          console.warn("Error in useAuthorConferenceInput", error)
          if (current) setState({ ...empty, loading: false, error })
        }
      }
    )
    return () => {
      current = false
      unsubscribe()
    }
  }, [uid])

  return state
}
