import { Card as MapleCard } from "components/Card"
import { useAuth } from "components/auth"
import { Entry } from "components/conference/input/Entry"
import { InputContext } from "components/conference/input/context"
import { conferenceName } from "components/conference/types"
import { ConferenceTestimony, useAuthorConferenceInput } from "components/db"
import { getConference } from "components/db/conferences"
import { Internal, maple } from "components/links"
import { NoResults } from "components/search/NoResults"
import { Head } from "components/TestimonyCard/ViewTestimony"
import { useTranslation } from "next-i18next"
import { useRouter } from "next/router"
import { useContext } from "react"
import { useAsync } from "react-async-hook"
import { Card as BootstrapCard } from "react-bootstrap"
import styled from "styled-components"

const conferenceHref = (x: ConferenceTestimony) =>
  `${maple.conference({ court: x.court, id: x.conferenceId! })}#input`

/** A profile's input on conference committees, in the profile page's card
 * (as its Testimonies). */
export function ProfileConferenceInput({
  uid,
  isOrg,
  className
}: {
  uid: string
  isOrg?: boolean
  className?: string
}) {
  const { t } = useTranslation("profile")
  return (
    <MapleCard
      className={`${className ?? ""} bg-white`}
      headerElement={
        <Head>
          {t(isOrg ? "conferenceInput.orgHeader" : "conferenceInput.header")}
        </Head>
      }
      body={
        <BootstrapCard.Body>
          <ConferenceInputList uid={uid} />
        </BootstrapCard.Body>
      }
    />
  )
}

/** A profile's input on conference committees, each under the conference it
 * was filed on, drawn as the conference page draws it. A cosign names the
 * input it cosigns, which opens that conference. */
export function ConferenceInputList({ uid }: { uid: string }) {
  const { t } = useTranslation("profile")
  const { user } = useAuth()
  const router = useRouter()
  // Entry reads only the parents from the conference page's context; the
  // rest serves the actions and the opened entry, which a profile leaves out.
  const defaults = useContext(InputContext)
  const { items, parents, loading } = useAuthorConferenceInput(uid)

  if (loading) return null
  if (items.length === 0)
    return <NoResults>{t("conferenceInput.empty")}</NoResults>
  return (
    <InputContext.Provider value={{ ...defaults, byId: parents }}>
      <Summary>{t("conferenceInput.summary", { count: items.length })}</Summary>
      <List>
        {items.map(x => (
          <li key={x.id}>
            <ConferenceLink testimony={x} />
            <Entry
              testimony={x}
              own={x.authorUid === user?.uid}
              onOpen={parent => router.push(conferenceHref(parent))}
            />
          </li>
        ))}
      </List>
    </InputContext.Provider>
  )
}

/** The conference an input was filed on, by its name, linked to its input;
 * the bill's title until it is read, or if it cannot be. */
function ConferenceLink({ testimony: x }: { testimony: ConferenceTestimony }) {
  const conference = useAsync(getConference, [x.court, x.conferenceId!]).result
  return (
    <Conference>
      <Internal href={conferenceHref(x)}>
        {(conference && conferenceName(conference)) || x.billTitle}
      </Internal>
    </Conference>
  )
}

const Summary = styled.p`
  margin-bottom: 1rem;
`

const List = styled.ul`
  display: grid;
  gap: 1.5rem;
  list-style: none;
  margin: 0;
  padding: 0;
`

const Conference = styled.div`
  font-weight: 600;
  margin-bottom: 0.5rem;
`
