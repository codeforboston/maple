import { MouseEvent, useState } from "react"
import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { faPlay } from "@fortawesome/free-solid-svg-icons"
import { BetaBanner } from "../shared/BetaBanner"
import { Internal, maple } from "../links"
import { TutorialModal } from "./TutorialModal"

const Wrap = styled.div<{ $stacked: boolean }>`
  ${({ $stacked }) =>
    $stacked
      ? `@media (max-width: 767.98px) {
          && p {
            flex-direction: column;
          }
          && .beta-tag {
            margin-right: 0;
            margin-bottom: 0.5rem;
          }
          && .words {
            text-align: center;
          }
        }`
      : ""}
`

const Gap = styled.span`
  word-spacing: 0.6em;
`

const Link = styled(Internal)`
  white-space: nowrap;

  && {
    text-decoration: none;
  }

  &:hover,
  &:focus-visible {
    color: inherit;
  }
`

/**
 * The section's beta note, over the Conference Committees page and each
 * conference's page alike, so it stays as a reader moves between them. Sticks
 * at the top of the window once it reaches it, the conference's title and tabs
 * pinning under it (styles/globals.css, navbar.ts).
 */
export function ConferenceBetaBanner({
  tagOnlyOnMobile = false,
  tutorial = false,
  stacked = false
}: {
  /** On a phone, the BETA tag alone (BetaBanner's tagOnlyOnMobile). */
  tagOnlyOnMobile?: boolean
  tutorial?: boolean
  stacked?: boolean
}) {
  const { t } = useTranslation("conferences")
  const [watching, setWatching] = useState(false)
  const openTutorial = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
      return
    e.preventDefault()
    setWatching(true)
  }
  return (
    <Wrap className="conference-beta-banner" $stacked={stacked}>
      <BetaBanner
        tagOnlyOnMobile={tagOnlyOnMobile}
        after={
          tutorial ? (
            <>
              <Gap>{" "}</Gap>
              <Link
                href={maple.conferenceTutorial()}
                onClick={openTutorial}
                aria-haspopup="dialog"
              >
                <FontAwesomeIcon
                  icon={faPlay}
                  aria-hidden
                  style={{
                    fontSize: "0.7em",
                    marginRight: "0.4em",
                    verticalAlign: "baseline"
                  }}
                />
                {t("tutorial.link")}
              </Link>
            </>
          ) : undefined
        }
      >
        {t("beta_feedback")}
      </BetaBanner>
      {tutorial && (
        <TutorialModal show={watching} onHide={() => setWatching(false)} />
      )}
    </Wrap>
  )
}
