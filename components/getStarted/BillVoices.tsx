import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { Spinner } from "components/bootstrap"
import { usePublishedTestimonyListing } from "components/db/testimony/usePublishedTestimonyListing"
import { Internal, maple } from "components/links"

/** The positions testimony takes, in the order the tour lists them. */
export const VOICE_POSITIONS = ["endorse", "oppose", "neutral"] as const
export type VoicePosition = (typeof VOICE_POSITIONS)[number]

/** One person's or organization's testimony on the bill, as the tour quotes
 * it. */
export type Voice = {
  authorUid: string
  name: string
  position: VoicePosition
  excerpt: string
  /** The testimony's own page. */
  href: string
}

/** Published testimony, as far as a quote needs it. */
export type VoiceSource = {
  authorUid: string
  fullName: string
  position: VoicePosition
  content: string
}

/** As much of a testimony as the tour quotes; its own page has the rest. */
const EXCERPT_LENGTH = 220

/** The start of a testimony as one line of plain words, cut at a word. */
export const excerptOf = (content: string) => {
  const words = content
    // The marks of emphasis, headings and quotes in the text as written.
    .replace(/\*\*|__|^\s*[#>]+\s*/gm, "")
    .replace(/\s+/g, " ")
    .trim()
  if (words.length <= EXCERPT_LENGTH) return words
  const cut = words.slice(0, EXCERPT_LENGTH)
  const end = cut.lastIndexOf(" ")
  return `${cut.slice(0, end > 0 ? end : EXCERPT_LENGTH).trimEnd()}…`
}

/**
 * The newest testimony from each position, endorse first. The list comes
 * newest first, so the first of a position found is the one kept: each side
 * gets one voice, however many spoke on it.
 */
export const pickVoices = (
  testimony: VoiceSource[],
  bill: { id: string; court: number }
): Voice[] =>
  VOICE_POSITIONS.flatMap(position => {
    const found = testimony.find(t => t.position === position)
    return found
      ? [
          {
            authorUid: found.authorUid,
            name: found.fullName,
            position,
            excerpt: excerptOf(found.content),
            href: maple.userTestimony({
              authorUid: found.authorUid,
              billId: bill.id,
              court: bill.court
            })
          }
        ]
      : []
  })

/* Doubled, to outrank the bill card's own rule for the lists inside it. */
export const Quotes = styled.ul`
  && {
    list-style: none;
    margin: 0 0 0.5rem;
    padding: 0;
  }
  display: grid;
  row-gap: 0.5rem;

  li {
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--maple-surface-border);
    border-radius: var(--maple-radius-lg);
    background: var(--maple-surface-base);
  }
  blockquote {
    margin: 0 0 0.25rem;
    font-size: 0.9375rem;
    color: var(--maple-text-strong);
    overflow-wrap: anywhere;
  }
  .by {
    font-size: 0.8125rem;
    color: var(--maple-text-muted);
  }
`

/** The quotes, each with who said it, where they stood, and a link to the
 * whole of it. */
export function VoiceList({ voices }: { voices: Voice[] }) {
  const { t } = useTranslation("getStarted")
  return (
    <Quotes>
      {voices.map(voice => (
        <li key={voice.position}>
          <blockquote>{voice.excerpt}</blockquote>
          <span className="by">
            {t("bill.voice.by", {
              name: voice.name,
              position: t(`practice.${voice.position}`)
            })}{" "}
            {/* A new tab, so the draft on this page is kept. */}
            <Internal href={voice.href} target="_blank" rel="noreferrer">
              {t("bill.voice.read")}
            </Internal>
          </span>
        </li>
      ))}
    </Quotes>
  )
}

/**
 * What people have said about the chosen bill on MAPLE, in their own words:
 * the newest testimony from each position, from the bill page's own listing.
 * The tour shows the counts beside it; with no testimony, or none that
 * loads, this shows nothing.
 */
export default function BillVoices({
  bill
}: {
  bill: { id: string; court: number }
}) {
  const { t } = useTranslation("getStarted")
  const { items } = usePublishedTestimonyListing({
    court: bill.court,
    billId: bill.id
  })
  const voices = pickVoices((items.result ?? []) as VoiceSource[], bill)

  if (items.error) return null
  if (items.loading && voices.length === 0)
    return (
      <Spinner animation="border" size="sm" role="status">
        <span className="visually-hidden">{t("bill.voice.loading")}</span>
      </Spinner>
    )
  if (voices.length === 0) return null
  return (
    <>
      <p className="fine">{t("bill.voice.newest")}</p>
      <VoiceList voices={voices} />
    </>
  )
}
