import { firestore } from "components/firebase"
import { PendingUpgradeBanner } from "components/PendingUpgradeBanner"
import { FollowContext, OrgFollowStatus } from "components/shared/FollowContext"
import { collectionGroup, getDocs, query } from "firebase/firestore"
import { useTranslation } from "next-i18next"
import ErrorPage from "next/error"
import { useEffect, useState } from "react"
import ViewTestimony from "../TestimonyCard/ViewTestimony"
import { Role, useAuth } from "../auth"
import { Col, Container, Row, Spinner } from "../bootstrap"
import { getWhere, usePublicProfile, usePublishedTestimonyListing } from "../db"
import { PageBanner } from "../shared/PageBanner"
import { OrgContactInfo } from "./OrgContactInfo"
import { ProfileAboutSection } from "./ProfileAboutSection"
import { ProfileConferenceInput } from "./ProfileConferenceInput"
import { ProfileHeader } from "./ProfileHeader"
import { ProfileLegislators } from "./ProfileLegislators"
import { VerifyAccountSection } from "components/shared"
import { VerifyAccountSectionLegacy } from "./VerifyAccountSectionLegacy"
import { useFlags } from "components/featureFlags"

export function ProfilePage(profileprops: {
  id: string
  verifyisorg?: boolean
}) {
  const { user, claims } = useAuth()
  const { result: profile, loading } = usePublicProfile(
    profileprops.id,
    profileprops.verifyisorg
  )
  const isCurrentUser = user?.uid === profileprops.id
  const role: Role = profile?.role || "user"
  const isPendingUpgrade = claims?.role === "pendingUpgrade"
  const isOrg: boolean =
    role === "organization" || role === "pendingUpgrade" || false
  const testimony = usePublishedTestimonyListing({
    uid: profileprops.id
  })

  const [totalUserPubTestimony, setTotalUserPubTestimony] = useState<
    number | undefined
  >()

  const { phoneVerificationUI } = useFlags()

  useEffect(() => {
    const countPublishedTestimony = async () => {
      const pubTestRef = query(
        collectionGroup(firestore, "publishedTestimony"),
        // As the listing reads it: input on a conference has its own card.
        ...getWhere({ uid: profileprops.id })
      )
      const publishedTestimony = await getDocs(pubTestRef)
      setTotalUserPubTestimony(publishedTestimony.size)
    }

    countPublishedTestimony()
  }, [profileprops.id])

  const { t } = useTranslation("profile")
  const [followStatus, setFollowStatus] = useState<OrgFollowStatus>({})

  const [isProfilePublic, onProfilePublicityChanged] = useState<
    boolean | undefined
  >(false)

  /* profile?.public will not cause the <PageBanner> component to properly
     rerender to show current "publicity" when it is changed in the Settings
     dialog's Public/Private menu. This leads to the <PageBanner> displaying
     incorrect/unsynced information.

     A state variable is used to enforce a rerender on profile update when
     publicity is changed.

     see variable: isProfilePublic, onProfilePublicityChanged
   */

  useEffect(() => {
    onProfilePublicityChanged(profile?.public)
  }, [profile?.public])

  if (loading) {
    return (
      <Row>
        <Spinner animation="border" className="mx-auto" />
      </Row>
    )
  }
  if (!profile) {
    return <ErrorPage statusCode={404} withDarkMode={false} />
  }

  // Verify Account as a plain white card with its heading inside, as on Edit
  // Profile (styles/globals.css).
  const verifyAccount =
    phoneVerificationUI &&
    isCurrentUser &&
    (!user.emailVerified || !profile.phoneVerified) ? (
      <Row className="mt-4">
        <Col className="verify-account-card">
          <VerifyAccountSection
            className="mb-4"
            user={user}
            profile={profile}
            onlyVisibleNote
          />
        </Col>
      </Row>
    ) : null

  return (
    <FollowContext.Provider value={{ followStatus, setFollowStatus }}>
      {isPendingUpgrade && isCurrentUser && <PendingUpgradeBanner />}
      {["user", "admin"].includes(role) && isCurrentUser ? (
        <>
          <PageBanner>
            {" "}
            {t("content.viewingProfile")}
            <br />
            {isProfilePublic
              ? t("content.publicProfile")
              : t("content.privateProfile")}
          </PageBanner>
        </>
      ) : null}
      <Container>
        {/* Verify Account first, right under the banner that asks for it. */}
        {verifyAccount}
        <ProfileHeader
          profileId={profileprops.id}
          isUser={isCurrentUser}
          profile={profile}
        />

        {!phoneVerificationUI && isCurrentUser && !user.emailVerified ? (
          <Row>
            <Col>
              <VerifyAccountSectionLegacy className="mb-4" user={user} />
            </Col>
          </Row>
        ) : null}

        <Row>{isOrg ? <OrgContactInfo profile={profile} /> : <></>}</Row>

        <Row>
          <Col className={`mb-4 mb-md-0`}>
            <ProfileAboutSection isOrg={isOrg} profile={profile} />
          </Col>
          {!isOrg && (
            <Col xs={12} md={5}>
              <ProfileLegislators
                rep={profile?.representative}
                senator={profile?.senator}
                className={`h-100`}
              />
            </Col>
          )}
        </Row>

        <Row className="pt-4">
          <Col xs={12}>
            <ViewTestimony
              {...testimony} // return from the usePublishedTestimonyListing hook, includes full testimony object
              totalTestimonies={totalUserPubTestimony} // total number of testimonies published by user
              onProfilePage={true}
              className="mb-4"
              isOrg={isOrg}
            />
          </Col>
        </Row>

        <Row>
          <Col xs={12}>
            <ProfileConferenceInput
              uid={profileprops.id}
              isOrg={isOrg}
              className="mb-4"
            />
          </Col>
        </Row>
      </Container>
    </FollowContext.Provider>
  )
}
