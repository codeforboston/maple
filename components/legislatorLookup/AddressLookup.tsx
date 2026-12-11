import { Trans, useTranslation } from "next-i18next"
import {
  ChangeEvent,
  KeyboardEvent,
  ReactNode,
  useEffect,
  useId,
  useRef,
  useState
} from "react"
import { Button, Form, Spinner } from "../bootstrap"
import { MemberSearchIndex } from "../db"
import { External } from "../links"
import { tidyAddress } from "./format"
import {
  CandidateDecision,
  decideCandidate,
  DistrictsNotFoundError,
  LegislatorLookupResult,
  lookUpLegislators,
  Seat
} from "./lookup"
import {
  AddressCandidate,
  AddressSuggestion,
  geocodeAddress,
  suggestAddresses
} from "./massgis"

export const FIND_MY_LEGISLATOR_URL =
  "https://malegislature.gov/Search/FindMyLegislator"

/** Suggestions start once this many characters are typed... */
export const MIN_SUGGEST_CHARS = 3
/** ...and wait this long after the last keystroke, so a fast typist sends one
 * request rather than one per letter. */
export const SUGGEST_DELAY_MS = 250

type Status =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "choose"; candidates: AddressCandidate[] }
  | { kind: "found"; result: LegislatorLookupResult }
  | {
      kind:
        | "needsTown"
        | "needsHouseNumber"
        | "notFound"
        | "unavailable"
        | "saveFailed"
        | "undone"
    }

export type AddressLookupProps = {
  index: MemberSearchIndex
  /** Called with the legislators for the address, to save them. A seat with
   * no member (a vacancy) is passed as null. */
  onFound: (result: LegislatorLookupResult) => Promise<unknown> | void
  /** Puts back the legislators the last lookup replaced. When given, an
   * "Undo" button follows a match. */
  onUndo?: () => Promise<unknown> | void
  /** What to say after a match, in place of "we've filled in your
   * legislators below": for a page with no pickers below, such as the guided
   * sign-up's step that asks where a person lives. */
  foundNote?: (result: LegislatorLookupResult) => ReactNode
}

/**
 * An address box that finds the user's state representative and senator and
 * hands them to `onFound`. Sits above the representative and senator pickers,
 * which stay available for choosing by hand.
 *
 * As the user types, real addresses from the state's geocoder are suggested
 * under the box (the WAI-ARIA combobox pattern, list autocomplete with manual
 * selection). Picking one looks it up at once. The typed text can also be
 * looked up as it stands, with Enter or the button.
 *
 * It is not a <form>: on Edit Profile it sits inside the profile's own form,
 * and submitting a nested form also submits the outer one, which saves the
 * profile and leaves the page. So the button is an ordinary button, and Enter
 * is handled here and never reaches the outer form.
 */
export const AddressLookup = ({
  index,
  onFound,
  onUndo,
  foundNote
}: AddressLookupProps) => {
  const { t } = useTranslation("editProfile")
  const inputId = useId()
  const listId = useId()
  const hintId = useId()
  const chooseId = useId()
  const [address, setAddress] = useState("")
  const [status, setStatus] = useState<Status>({ kind: "idle" })
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const request = useRef<AbortController>(undefined)
  const busy = status.kind === "busy"

  const stopSuggesting = () => {
    clearTimeout(timer.current)
    request.current?.abort()
  }
  const closeList = () => {
    setOpen(false)
    setActive(-1)
  }
  useEffect(() => stopSuggesting, [])

  const suggest = (text: string) => {
    stopSuggesting()
    if (text.trim().length < MIN_SUGGEST_CHARS) {
      setSuggestions([])
      closeList()
      return
    }
    timer.current = setTimeout(async () => {
      const controller = new AbortController()
      request.current = controller
      try {
        const found = await suggestAddresses(text.trim(), {
          signal: controller.signal
        })
        if (controller.signal.aborted) return
        setSuggestions(found)
        setActive(-1)
        setOpen(found.length > 0)
      } catch {
        // Suggestions are a convenience: the typed address can still be
        // looked up with the button.
        if (controller.signal.aborted) return
        setSuggestions([])
        closeList()
      }
    }, SUGGEST_DELAY_MS)
  }

  const locate = async (candidate: AddressCandidate) => {
    setStatus({ kind: "busy" })
    let result: LegislatorLookupResult
    try {
      result = await lookUpLegislators(candidate, index)
    } catch (e) {
      setStatus({
        kind: e instanceof DistrictsNotFoundError ? "notFound" : "unavailable"
      })
      return
    }
    try {
      await onFound(result)
      setStatus({ kind: "found", result })
    } catch {
      setStatus({ kind: "saveFailed" })
    }
  }

  /** Geocodes and acts on the result: a lookup, a choice, or a message. */
  const resolve = async (text: string, magicKey?: string) => {
    stopSuggesting()
    closeList()
    setSuggestions([])
    setStatus({ kind: "busy" })
    let decision: CandidateDecision
    try {
      decision = decideCandidate(
        await geocodeAddress(text, undefined, magicKey),
        text
      )
    } catch {
      setStatus({ kind: "unavailable" })
      return
    }
    switch (decision.kind) {
      case "match":
        return locate(decision.candidate)
      case "choose":
        return setStatus({ kind: "choose", candidates: decision.candidates })
      default:
        return setStatus({ kind: decision.kind })
    }
  }

  const search = () => {
    const query = address.trim()
    if (!query || busy) return
    void resolve(query)
  }

  const pick = (suggestion: AddressSuggestion) => {
    setAddress(tidyAddress(suggestion.text))
    void resolve(suggestion.text, suggestion.magicKey)
  }

  const undo = async () => {
    try {
      await onUndo?.()
      setStatus({ kind: "undone" })
    } catch {
      setStatus({ kind: "saveFailed" })
    }
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    setAddress(event.target.value)
    suggest(event.target.value)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = suggestions.length
    switch (event.key) {
      case "ArrowDown":
        if (!count) return
        event.preventDefault()
        setOpen(true)
        setActive(i => (i + 1) % count)
        return
      case "ArrowUp":
        if (!count) return
        event.preventDefault()
        setOpen(true)
        setActive(i => (i <= 0 ? count - 1 : i - 1))
        return
      case "Enter":
        // With a suggestion highlighted, Enter picks it; otherwise it looks up
        // the typed address. Either way it must not submit a surrounding form.
        event.preventDefault()
        if (open && active >= 0) pick(suggestions[active])
        else search()
        return
      case "Escape":
        if (open) {
          event.preventDefault()
          closeList()
        }
        return
    }
  }

  const headingLabel = {
    className: "h6",
    style: { fontFamily: "var(--maple-font-heading)" }
  }
  const optionId = (i: number) => `${listId}-option-${i}`

  return (
    <div className="mb-4" role="search">
      <Form.Label htmlFor={inputId} {...headingLabel}>
        {t("legislator.lookup.label")}
      </Form.Label>
      <div className="d-flex flex-wrap gap-2">
        <div
          className="position-relative flex-grow-1"
          style={{ minWidth: "12rem" }}
        >
          <Form.Control
            id={inputId}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={
              open && active >= 0 ? optionId(active) : undefined
            }
            aria-describedby={hintId}
            // The suggestions replace the browser's own address list, which
            // would otherwise open on top of them.
            autoComplete="off"
            placeholder={t("legislator.lookup.placeholder")}
            value={address}
            onChange={onChange}
            onKeyDown={onKeyDown}
            onBlur={closeList}
          />
          <ul
            id={listId}
            role="listbox"
            aria-label={t("legislator.lookup.suggestions")}
            hidden={!open}
            className="list-group position-absolute w-100 shadow-sm mt-1"
            style={{
              zIndex: 1000,
              top: "100%",
              maxHeight: "18rem",
              overflowY: "auto"
            }}
          >
            {suggestions.map((suggestion, i) => (
              <li
                key={suggestion.magicKey}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                className={`list-group-item list-group-item-action${
                  i === active ? " active" : ""
                }`}
                style={{ cursor: "pointer" }}
                // Keep focus in the box, so the list doesn't close before the
                // click lands.
                onMouseDown={event => event.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(suggestion)}
              >
                {tidyAddress(suggestion.text)}
              </li>
            ))}
          </ul>
        </div>
        <Button
          type="button"
          onClick={search}
          disabled={busy || !address.trim()}
        >
          {busy ? (
            <>
              <Spinner
                as="span"
                animation="border"
                size="sm"
                role="status"
                aria-hidden="true"
                className="me-2"
              />
              {t("legislator.lookup.searching")}
            </>
          ) : (
            t("legislator.lookup.find")
          )}
        </Button>
      </div>
      <Form.Text id={hintId} muted>
        {t("legislator.lookup.privacy")}
      </Form.Text>
      <div className="visually-hidden" aria-live="polite">
        {open &&
          t("legislator.lookup.suggestionCount", { count: suggestions.length })}
      </div>

      <div aria-live="polite" className="mt-2">
        {status.kind === "found" &&
          (foundNote ? (
            foundNote(status.result)
          ) : (
            <Found result={status.result} onUndo={onUndo && undo} />
          ))}

        {status.kind === "undone" && (
          <p className="mb-0">{t("legislator.lookup.undone")}</p>
        )}

        {status.kind === "choose" && (
          <div role="group" aria-labelledby={chooseId}>
            <p id={chooseId} className="mb-2">
              {t("legislator.lookup.choose")}
            </p>
            <div className="d-grid gap-2">
              {status.candidates.map(candidate => (
                <Button
                  key={candidate.address}
                  variant="outline-secondary"
                  size="sm"
                  className="text-start"
                  onClick={() => {
                    setAddress(tidyAddress(candidate.address))
                    void locate(candidate)
                  }}
                >
                  {tidyAddress(candidate.address)}
                </Button>
              ))}
            </div>
            <p className="small text-muted mt-2 mb-0">
              {t("legislator.lookup.noneOfThese")}
            </p>
          </div>
        )}

        {(status.kind === "needsTown" ||
          status.kind === "needsHouseNumber" ||
          status.kind === "notFound" ||
          status.kind === "saveFailed") && (
          <p className="text-danger mb-0">
            {t(`legislator.lookup.${status.kind}`)}
          </p>
        )}

        {status.kind === "unavailable" && (
          <p className="text-danger mb-0">
            <Trans
              t={t}
              i18nKey="legislator.lookup.unavailable"
              components={[
                // eslint-disable-next-line react/jsx-key
                <External href={FIND_MY_LEGISLATOR_URL} />
              ]}
            />
          </p>
        )}
      </div>
    </div>
  )
}

const Found = ({
  result,
  onUndo
}: {
  result: LegislatorLookupResult
  onUndo?: () => void
}) => {
  const { t } = useTranslation("editProfile")
  const seats: [Seat, string][] = [
    [result.representative, t("legislator.lookup.house")],
    [result.senator, t("legislator.lookup.senate")]
  ]
  return (
    <>
      <p className="mb-0">
        <Trans
          t={t}
          i18nKey="legislator.lookup.found"
          values={{ address: tidyAddress(result.address) }}
          components={[
            // eslint-disable-next-line react/jsx-key
            <strong />
          ]}
        />
        {onUndo && (
          <>
            {" "}
            <Button
              variant="link"
              size="sm"
              className="p-0 align-baseline"
              onClick={onUndo}
            >
              {t("legislator.lookup.undo")}
            </Button>
          </>
        )}
      </p>
      {seats
        .filter(([seat]) => !seat.member)
        .map(([seat, chamber]) => (
          <p key={chamber} className="mb-0 mt-1">
            {t("legislator.lookup.vacant", {
              chamber,
              district: seat.district
            })}
          </p>
        ))}
    </>
  )
}
