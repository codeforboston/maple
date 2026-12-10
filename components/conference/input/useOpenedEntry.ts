import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/router"
import { ConferenceTestimony } from "components/db"
import { EntryView } from "./EntryModal"

/**
 * The entry Public Input has open in its popup (EntryModal), and the ways to
 * open, move and close it. The opened entry is in the address
 * (`?input=<id>`), and the popup's other tabs with it (`&view=cosigns`), so
 * it can be linked to and Back closes it. A cosign has no popup of its own:
 * its address opens what it cosigns, on the Cosigners' Posts tab, the cosign
 * picked there (pickedCosign).
 */
export function useOpenedEntry(items: ConferenceTestimony[]) {
  const router = useRouter()
  const openedId =
    typeof router.query.input === "string" ? router.query.input : undefined
  const { opened, pickedCosign } = useMemo(() => {
    const target = items.find(x => x.id === openedId)
    const parent = target?.cosignOfId
      ? items.find(x => x.id === target.cosignOfId)
      : undefined
    return parent
      ? { opened: parent, pickedCosign: target }
      : { opened: target, pickedCosign: undefined }
  }, [items, openedId])
  const openedView: EntryView = pickedCosign
    ? "cosigns3"
    : router.query.view === "cosigns" || router.query.view === "cosigns3"
    ? router.query.view
    : "input"
  // True when opening added the address here, so closing steps back over it
  // rather than leaving the page twice in the history. A pasted link has no
  // entry to step back to.
  const pushed = useRef(false)
  // Keeps the section's #hash and any other parameters.
  const addressWith = (id?: string, view: EntryView = "input") => {
    const url = new URL(window.location.href)
    if (id) url.searchParams.set("input", id)
    else url.searchParams.delete("input")
    if (id && view !== "input") url.searchParams.set("view", view)
    else url.searchParams.delete("view")
    return url.pathname + url.search + url.hash
  }
  // Whether the opened entry's cosigns with input show under its card in
  // the popup (PublicInput's popupCard): hidden to start, each time one
  // opens.
  const [popupListOpen, setPopupListOpen] = useState(false)
  // The entries the popup came through to the one it shows, each with the
  // tab it was on, as a cosign's link opens what it cosigns, for its back
  // chevron; newest last. Not kept in the history, so Back and the X still
  // close the popup whole.
  const [trail, setTrail] = useState<
    { entry: ConferenceTestimony; view: EntryView }[]
  >([])
  const setOpened = (x: ConferenceTestimony, view: EntryView = "input") => {
    pushed.current = true
    setPopupListOpen(false)
    setTrail([])
    // The page's own place in the history marked first as shallow and not to
    // be scrolled: closing steps back to it (closeOpened), and the router
    // otherwise takes that step as a fresh visit, sending the page to its
    // top or to the #section in its address.
    router
      .replace(addressWith(), undefined, { shallow: true, scroll: false })
      .then(() =>
        router.push(addressWith(x.id, view), undefined, {
          shallow: true,
          scroll: false
        })
      )
  }
  // A new tab takes the address's place rather than adding to it, so Back
  // still closes the popup.
  const setOpenedView = (view: EntryView) => {
    if (!opened) return
    router.replace(addressWith(opened.id, view), undefined, {
      shallow: true,
      scroll: false
    })
  }
  // Inside the popup, another entry in its place, taking the address's
  // place too, so Back still closes the popup.
  const showInPopup = (x: ConferenceTestimony, view: EntryView = "input") => {
    setPopupListOpen(false)
    router.replace(addressWith(x.id, view), undefined, {
      shallow: true,
      scroll: false
    })
  }
  // One of the opened entry's own cosigns stays in this popup, picked on its
  // Cosigners' Posts tab, so it leaves no step to go back to.
  const openFromPopup = (x: ConferenceTestimony, view?: EntryView) => {
    if (opened && x.cosignOfId !== opened.id)
      setTrail(was => [...was, { entry: opened, view: openedView }])
    showInPopup(x, view)
  }
  const backInPopup = () => {
    const last = trail[trail.length - 1]
    if (!last) return
    setTrail(was => was.slice(0, -1))
    showInPopup(last.entry, last.view)
  }
  const closeOpened = () => {
    setTrail([])
    if (pushed.current) {
      pushed.current = false
      router.back()
    } else
      router.replace(addressWith(), undefined, { shallow: true, scroll: false })
  }
  return {
    opened,
    openedView,
    pickedCosign,
    popupListOpen,
    setPopupListOpen,
    setOpened,
    setOpenedView,
    openFromPopup,
    /** Only once the popup has come through another entry. */
    backInPopup: trail.length > 0 ? backInPopup : undefined,
    closeOpened
  }
}
