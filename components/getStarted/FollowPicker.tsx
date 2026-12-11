import { useTranslation } from "next-i18next"
import { useEffect, useState } from "react"
import styled from "styled-components"
import { useAuth } from "components/auth"
import { Spinner } from "components/bootstrap"
import { getProfile } from "components/db/profile"
import { usePublishedTestimonyListing } from "components/db/testimony/usePublishedTestimonyListing"
import { formatBillId } from "components/formatting"
import { Internal } from "components/links"
import {
  BaseFollowButton,
  FollowUserButton
} from "components/shared/FollowButton"
import {
  billTopicName,
  followBill,
  unfollowBill
} from "components/shared/FollowingQueries"

/** A person or organization the tour offers to follow. */
export type FollowChoice = {
  profileId: string
  name: string
  /** Where they stood on the chosen bill, for those who testified on it. */
  position?: "endorse" | "neutral" | "oppose"
}

/** The bill the tour offers to follow: the one chosen, once it has loaded. */
export type FollowBill = { id: string; court: number }

/** How many of the organizations that testified on the bill are offered. */
const ORGANIZATIONS = 6

const Rows = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  row-gap: 0.5rem;
`

/** One thing to follow: its name and a line about it, then the button. */
const Row = styled.li`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--maple-surface-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-surface-base);

  .who {
    display: grid;
    min-width: 0;
  }
  .name {
    font-weight: 700;
    color: var(--maple-text-strong);
    overflow-wrap: anywhere;
  }
  .facts {
    font-size: 0.9375rem;
    color: var(--maple-text-muted);
  }
  .follow-button {
    flex: none;
  }
`

const Section = styled.section`
  display: grid;
  row-gap: 0.5rem;
  margin-bottom: 1rem;
`

/** People and organizations to follow, each with a link to their profile. */
export function FollowChoiceList({ choices }: { choices: FollowChoice[] }) {
  const { t } = useTranslation("getStarted")
  return (
    <Rows>
      {choices.map(choice => (
        <Row key={choice.profileId}>
          <span className="who">
            {/* A new tab, so the draft on this page is kept. */}
            <Internal
              href={`/profile?id=${choice.profileId}`}
              className="name"
              target="_blank"
              rel="noreferrer"
            >
              {choice.name}
            </Internal>
            {choice.position && (
              <span className="facts">
                {t("follow.position", {
                  position: t(`practice.${choice.position}`)
                })}
              </span>
            )}
          </span>
          <FollowUserButton
            profileId={choice.profileId}
            userName={choice.name}
          />
        </Row>
      ))}
    </Rows>
  )
}

/** The chosen bill, to follow as it moves. */
function BillRow({ bill }: { bill: FollowBill }) {
  const { t } = useTranslation("getStarted")
  const uid = useAuth().user?.uid
  const number = formatBillId(bill.id)
  return (
    <Rows>
      <Row>
        <span className="who">
          <span className="name">{number}</span>
          <span className="facts">{t("follow.billFacts")}</span>
        </span>
        <BaseFollowButton
          topicName={billTopicName(bill.court, bill.id)}
          followAction={() => followBill(uid, bill)}
          unfollowAction={() => unfollowBill(uid, bill)}
          displayName={number}
        />
      </Row>
    </Rows>
  )
}

/** The profiles the link names, as they load. Null until they have; one that
 * is not there, or is private, is left out. */
function useSuggested(ids: string[]): FollowChoice[] | null {
  const key = ids.join(",")
  const [loaded, setLoaded] = useState<{
    key: string
    choices: FollowChoice[]
  }>()
  useEffect(() => {
    if (!key) return
    let wanted = true
    Promise.all(
      key.split(",").map(profileId =>
        getProfile(profileId).then(
          profile =>
            profile?.fullName ? { profileId, name: profile.fullName } : null,
          () => null
        )
      )
    ).then(
      found =>
        wanted &&
        setLoaded({
          key,
          choices: found.filter((c): c is FollowChoice => c !== null)
        })
    )
    return () => {
      wanted = false
    }
  }, [key])
  if (!key) return []
  return loaded?.key === key ? loaded.choices : null
}

/** The organizations that testified on the bill, newest first, whichever
 * position they took. Those the link already suggests are not repeated. */
function BillOrganizations({
  bill,
  exclude
}: {
  bill: FollowBill
  exclude: string[]
}) {
  const { t } = useTranslation("getStarted")
  const number = formatBillId(bill.id)
  // The bill page's own listing of its testimony, narrowed as its
  // Organizations tab narrows it.
  const { items, setFilter } = usePublishedTestimonyListing({
    court: bill.court,
    billId: bill.id
  })
  useEffect(() => {
    setFilter({ authorRole: "organization" })
    // Once, as the listing opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const seen = new Set(exclude)
  const choices: FollowChoice[] = []
  // The first page can arrive before the narrowing does, so individuals are
  // left out here too.
  for (const testimony of items.result ?? []) {
    if (testimony.authorRole !== "organization") continue
    if (seen.has(testimony.authorUid)) continue
    seen.add(testimony.authorUid)
    choices.push({
      profileId: testimony.authorUid,
      name: testimony.fullName || testimony.authorDisplayName,
      position: testimony.position
    })
  }

  return (
    <Section>
      <h3 className="subheading">
        {t("follow.organizations", { bill: number })}
      </h3>
      {items.error ? (
        <p className="note">{t("follow.failed")}</p>
      ) : items.loading && choices.length === 0 ? (
        <Spinner animation="border" size="sm" role="status">
          <span className="visually-hidden">{t("follow.loading")}</span>
        </Spinner>
      ) : choices.length === 0 ? (
        <p className="note">{t("follow.noOrganizations", { bill: number })}</p>
      ) : (
        <>
          <FollowChoiceList choices={choices.slice(0, ORGANIZATIONS)} />
          <p className="note">{t("follow.organizationsNote")}</p>
        </>
      )}
    </Section>
  )
}

/**
 * What the tour offers to follow once a person has an account: the chosen
 * bill, the people or organizations a facilitator's link suggests, and the
 * organizations that testified on the bill. Following is the site's own,
 * through the same buttons as a bill's page and a profile.
 */
export default function FollowPicker({
  bill,
  suggested
}: {
  bill: FollowBill | null
  suggested: string[]
}) {
  const { t } = useTranslation("getStarted")
  const suggestedChoices = useSuggested(suggested)
  return (
    <>
      {bill && (
        <Section>
          <h3 className="subheading">{t("follow.billHeading")}</h3>
          <BillRow bill={bill} />
        </Section>
      )}
      {suggested.length > 0 && (
        <Section>
          <h3 className="subheading">{t("follow.suggested")}</h3>
          {suggestedChoices === null ? (
            <Spinner animation="border" size="sm" role="status">
              <span className="visually-hidden">{t("follow.loading")}</span>
            </Spinner>
          ) : suggestedChoices.length > 0 ? (
            <FollowChoiceList choices={suggestedChoices} />
          ) : (
            <p className="note">{t("follow.suggestedMissing")}</p>
          )}
        </Section>
      )}
      {bill && <BillOrganizations bill={bill} exclude={suggested} />}
    </>
  )
}
