import { useTranslation } from "next-i18next"
import { ReactElement } from "react"
import CardBootstrap from "react-bootstrap/Card"
import { usePublicProfile } from "components/db"
import { formatBillId } from "components/formatting"
import { Internal } from "components/links"

interface NewsfeedCardTitleProps {
  authorUid?: string
  billId?: string
  /** Set on testimony to a committee of conference: its conference page */
  conferenceHref?: string
  /** The conference's name, for a reader who follows it */
  conferenceName?: string | null
  /** The testimony cosigns another */
  cosigned?: boolean
  court?: string
  header?: string
  /** The stance of testimony on a bill, which the headline is worded by */
  position?: string
  subheader?: string
  timestamp?: string
  imgSrc?: string
  inHeaderElement?: ReactElement
  isBallotQuestionMatch?: boolean
  isBillMatch?: boolean
  isConferenceMatch?: boolean
  isUserMatch?: boolean
  type?: string
  userRole?: string
  isNewsfeed?: string
}

export const NewsfeedCardTitle = (props: NewsfeedCardTitleProps) => {
  const {
    authorUid,
    billId,
    conferenceHref,
    conferenceName,
    cosigned,
    court,
    header,
    isBillMatch,
    isBallotQuestionMatch,
    isConferenceMatch,
    isUserMatch,
    position,
    subheader,
    type,
    userRole,
    isNewsfeed
  } = props

  return (
    <CardBootstrap.Body className={`align-items-center d-flex px-2 pt-2 pb-0`}>
      <CardHeaderImg type={type} userRole={userRole} />
      <CardBootstrap.Body className="px-3 py-0">
        <CardTitleHeadline
          authorUid={authorUid}
          billId={billId}
          conferenceHref={conferenceHref}
          cosigned={cosigned}
          court={court}
          header={header}
          position={position}
          subheader={subheader}
          type={type}
        />
        {isNewsfeed ? (
          <CardTitleFollowing
            billId={billId}
            conferenceName={conferenceName}
            header={header}
            isConferenceMatch={isConferenceMatch}
            isBallotQuestionMatch={isBallotQuestionMatch}
            subheader={subheader}
            isBillMatch={isBillMatch}
            isUserMatch={isUserMatch}
            type={type}
          />
        ) : (
          <></>
        )}
      </CardBootstrap.Body>
    </CardBootstrap.Body>
  )
}

const CardHeaderImg = (props: NewsfeedCardTitleProps) => {
  const { type, userRole } = props

  let avatar = `individualUser.svg`
  if (userRole == `organization`) {
    avatar = `OrganizationUser.svg`
  }

  switch (type) {
    case "testimony":
      return (
        <div className="justify-content-middle d-flex flex-column align-items-center">
          <img alt="capitol building" src={avatar} width="32" height="32" />
        </div>
      )
    case "bill":
      return (
        <div className="justify-content-middle d-flex flex-column align-items-center">
          <img
            alt="capitol building"
            src={`/images/bill-capitol.svg`}
            width="32"
            height="32"
          />
        </div>
      )
    default:
      return <></>
  }
}

/** What testimony on a bill did. A neutral stance, or none, takes no side. */
const testimonyAction = (position?: string) => {
  switch (position) {
    case "endorse":
      return "newsfeed.endorsed"
    case "oppose":
      return "newsfeed.opposed"
    default:
      return "newsfeed.testified"
  }
}

const CardTitleHeadline = (props: NewsfeedCardTitleProps) => {
  const {
    authorUid,
    billId,
    conferenceHref,
    cosigned,
    court,
    header,
    position,
    subheader,
    type
  } = props
  const { t } = useTranslation("common")
  // The author's name links to their profile only where the reader can see
  // it, as on a bill's testimony; a private author's name is plain.
  const profile = usePublicProfile(authorUid)
  const linkToProfile = !!profile.result
  const action = !conferenceHref
    ? testimonyAction(position)
    : cosigned
    ? "newsfeed.conferenceCosign"
    : "newsfeed.conferenceInput"

  switch (type) {
    case "testimony":
      return (
        <>
          {header && subheader && (
            <CardBootstrap.Title
              className={`align-items-start fs-6 lh-sm mb-1 text-secondary`}
            >
              <strong>
                {linkToProfile ? (
                  <Internal href={`/profile?id=${authorUid}`}>
                    {subheader}
                  </Internal>
                ) : (
                  subheader
                )}
              </strong>

              {t(action)}
              <a href={conferenceHref ?? `/bills/${court}/${billId}`}>
                {billId && <strong>{formatBillId(billId)}</strong>}
              </a>
            </CardBootstrap.Title>
          )}
        </>
      )
    case "bill":
      return (
        <>
          {header && (
            <CardBootstrap.Title
              className={`align-items-start fs-6 lh-sm mb-1 text-secondary`}
            >
              {billId && (
                <a href={`/bills/${court}/${billId}`}>
                  <strong>{formatBillId(billId)}</strong>
                </a>
              )}{" "}
              {subheader && (
                <>
                  {t("newsfeed.actionUpdate")}
                  {subheader}
                </>
              )}
            </CardBootstrap.Title>
          )}
        </>
      )
    default:
      return (
        <CardBootstrap.Title
          className={`align-items-start fs-6 lh-sm mb-1 text-secondary`}
        >
          <strong>{header}</strong>
        </CardBootstrap.Title>
      )
  }
}

const CardTitleFollowing = (props: NewsfeedCardTitleProps) => {
  const {
    billId,
    conferenceName,
    header,
    isBallotQuestionMatch,
    isBillMatch,
    isConferenceMatch,
    isUserMatch,
    subheader,
    type
  } = props
  const { t } = useTranslation("common")

  if (type == ``) {
    return <></>
  } else if (type === `ballotQuestion`) {
    return (
      <>
        {header && (
          <CardBootstrap.Title
            className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
          >
            {isBallotQuestionMatch ? (
              <>{t("newsfeed.follow")}</>
            ) : (
              <>{t("newsfeed.notFollow")}</>
            )}
            <strong>{header}</strong>
          </CardBootstrap.Title>
        )}
      </>
    )
  } else if (type === `bill`) {
    return (
      <>
        {header && (
          <CardBootstrap.Title
            className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
          >
            {isBillMatch ? (
              <>{t("newsfeed.follow")}</>
            ) : (
              <>{t("newsfeed.notFollow")}</>
            )}
            {billId && <strong>{formatBillId(billId)}</strong>}
          </CardBootstrap.Title>
        )}
      </>
    )
  } else if (isConferenceMatch) {
    return (
      <CardBootstrap.Title
        className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
      >
        {t("newsfeed.follow")}
        <strong>{conferenceName || header}</strong>
        {isUserMatch && (
          <>
            {t("newsfeed.and")}
            {subheader}
          </>
        )}
      </CardBootstrap.Title>
    )
  } else if (isBillMatch && isUserMatch) {
    return (
      <CardBootstrap.Title
        className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
      >
        {t("newsfeed.follow")}
        {billId && <strong>{formatBillId(billId)}</strong>}
        {t("newsfeed.and")}
        {subheader}
      </CardBootstrap.Title>
    )
  } else if (isBillMatch === true && isUserMatch === false) {
    return (
      <CardBootstrap.Title
        className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
      >
        {t("newsfeed.follow")}
        {billId && <strong>{formatBillId(billId)}</strong>}
      </CardBootstrap.Title>
    )
  } else if (isBillMatch === false && isUserMatch === true) {
    return (
      <CardBootstrap.Title
        className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
      >
        {t("newsfeed.follow")}
        {subheader}
      </CardBootstrap.Title>
    )
  } else {
    return (
      <CardBootstrap.Title
        className={`align-items-start fs-6 lh-sm mb-1 text-body-tertiary`}
      >
        {t("newsfeed.notFollowEither")}
        {billId && <strong>{formatBillId(billId)}</strong>}
        {t("newsfeed.or")}
        {subheader}
      </CardBootstrap.Title>
    )
  }
}

export default NewsfeedCardTitle
