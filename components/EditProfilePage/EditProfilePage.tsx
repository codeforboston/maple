import { useTranslation } from "next-i18next"
import Router from "next/router"
import { useState } from "react"
import { Nav, TabPane } from "react-bootstrap"
import TabContainer from "react-bootstrap/TabContainer"
import { Frequency, useAuth } from "../auth"
import { Col, Container, Row, Spinner } from "../bootstrap"
import {
  Profile,
  ProfileHook,
  UseDraftTestimonyListing,
  UsePublishedTestimonyListing,
  useDraftTestimonyListing,
  useProfile,
  usePublishedTestimonyListing
} from "../db"
import { EditProfileHeader } from "./EditProfileHeader"
import { FollowingTab } from "./FollowingTab"
import { PersonalInfoTab } from "./PersonalInfoTab"
import ProfileSettingsModal from "./ProfileSettingsModal"
import { TitledSectionCard, VerifyAccountSection } from "components/shared"
import { StyledTabContent } from "./StyledEditProfileComponents"
import { TestimoniesTab } from "./TestimoniesTab"
import { ConferenceInputList } from "components/ProfilePage/ProfileConferenceInput"
import { useFlags } from "components/featureFlags"
import LoginPage from "components/Login/Login"
import { PendingUpgradeBanner } from "components/PendingUpgradeBanner"
import { FollowersTab } from "./FollowersTab"
import { TabsRow } from "components/OurTeam/OurTeam"

const tabTitle = [
  "about-you",
  "testimonies",
  "conference-input",
  "following",
  "followers"
] as const
export type TabTitles = (typeof tabTitle)[number]

export default function EditProfile({
  tabTitle = "about-you"
}: {
  tabTitle?: TabTitles
}) {
  const { user } = useAuth()
  const uid = user?.uid
  const result = useProfile()

  if (result.loading && uid) {
    return (
      <Row>
        <Spinner animation="border" className="mx-auto" />
      </Row>
    )
  }

  if (result.loading) {
    return <LoginPage />
  }

  if (result?.profile && uid) {
    return (
      <EditProfileForm
        actions={result}
        profile={result.profile}
        tabTitle={tabTitle}
        uid={uid}
      />
    )
  }
}

export function EditProfileForm({
  actions,
  profile,
  tabTitle,
  uid
}: {
  actions: ProfileHook
  profile: Profile
  tabTitle: TabTitles
  uid: string
}) {
  const handleOnClick = (t: TabTitles) => {
    Router.push(`/edit-profile/${t}`)
  }

  const {
    public: isPublic,
    notificationFrequency: notificationFrequency
  }: Profile = profile

  const [formUpdated, setFormUpdated] = useState(false)
  const [settingsModal, setSettingsModal] = useState<"show" | null>(null)
  const [notifications, setNotifications] = useState<Frequency>(
    notificationFrequency || "Weekly"
  )
  const [isProfilePublic, setIsProfilePublic] = useState<false | true>(
    isPublic ? isPublic : false
  )

  const onSettingsModalOpen = () => {
    setSettingsModal("show")
    setNotifications(notificationFrequency || "Weekly")
    setIsProfilePublic(isPublic ? isPublic : false)
  }

  const close = () => setSettingsModal(null)

  const publishedTestimonies: UsePublishedTestimonyListing =
    usePublishedTestimonyListing({ uid: uid })

  const draftTestimonies: UseDraftTestimonyListing = useDraftTestimonyListing({
    uid: uid
  })

  let isOrg = profile.role === "organization"

  const { claims, user } = useAuth()
  const isPendingUpgrade = claims?.role === "pendingUpgrade"

  isOrg = isOrg || isPendingUpgrade

  const { t } = useTranslation("editProfile")
  const [followerCount, setFollowerCount] = useState<number | null>(null)

  const tabs = [
    {
      title: t("tabs.personalInfo"),
      eventKey: "about-you",
      content: (
        <PersonalInfoTab
          profile={profile}
          actions={actions}
          uid={uid}
          isOrg={isOrg}
          setFormUpdated={setFormUpdated}
          className="mt-3 mb-4"
        />
      )
    },
    {
      title: t("tabs.testimonies"),
      eventKey: "testimonies",
      content: (
        <TestimoniesTab
          publishedTestimonies={publishedTestimonies.items.result ?? []}
          publishedTestimoniesPagination={publishedTestimonies.pagination}
          draftTestimonies={draftTestimonies.items.result ?? []}
          draftTestimoniesPagination={draftTestimonies.pagination}
        />
      )
    },
    {
      title: t("tabs.conferenceInput"),
      eventKey: "conference-input",
      // It listens to the author's input, so not until it is opened.
      mountOnEnter: true,
      content: (
        <Row className="mt-0">
          <Col xs={12} md={8}>
            <TitledSectionCard
              className="mt-3 mb-4"
              title={t("tabs.conferenceInput")}
            >
              <ConferenceInputList uid={uid} />
            </TitledSectionCard>
          </Col>
        </Row>
      )
    },
    {
      title: t("tabs.following"),
      eventKey: "following",
      content: <FollowingTab className="mt-3 mb-4" />
    },
    {
      title: followerCount
        ? t("tabs.followersWithCount", { count: followerCount })
        : t("tabs.followers"),
      eventKey: "followers",
      content: (
        <FollowersTab
          className="mt-3 mb-4"
          setFollowerCount={setFollowerCount}
        />
      )
    }
  ]

  const { followOrg, phoneVerificationUI } = useFlags()

  // Verify Account as a plain white card with its heading inside, like
  // General info, rather than a header band.
  const verifyAccount = phoneVerificationUI &&
    user &&
    (!user.emailVerified || !profile.phoneVerified) && (
      <div className="verify-account-card" style={{ marginTop: "1.5rem" }}>
        <VerifyAccountSection user={user} profile={profile} className="" />
      </div>
    )

  const shownTabs = tabs.filter(t => followOrg || t.eventKey !== "following")

  return (
    <>
      {isPendingUpgrade && <PendingUpgradeBanner />}

      <Container>
        {/* Verify Account first, above the heading, as on the profile page. */}
        {verifyAccount}
        <EditProfileHeader
          formUpdated={formUpdated}
          onSettingsModalOpen={onSettingsModalOpen}
          uid={uid}
          role={profile.role}
        />
        <TabContainer
          defaultActiveKey="about-you"
          activeKey={tabTitle}
          onSelect={(tabTitle: any) => handleOnClick(tabTitle)}
        >
          {/* The About > Our Team tabs (the our-team-tab class and its row),
              one column each, in a single tab list so the arrow keys move
              between them. Each is as tall as the row, its label at the foot,
              so a label that wraps keeps its underline in line. */}
          <div>
            <TabsRow className="py-2 g-0">
              <Nav className="our-team-tab">
                {shownTabs.map(t => (
                  <Nav.Item
                    key={t.eventKey}
                    as={Col}
                    className="d-flex text-center"
                  >
                    <Nav.Link
                      eventKey={t.eventKey}
                      className="flex-fill d-flex align-items-end justify-content-center"
                    >
                      {t.title}
                    </Nav.Link>
                  </Nav.Item>
                ))}
              </Nav>
            </TabsRow>
          </div>
          <StyledTabContent>
            {shownTabs.map(t => (
              <TabPane
                key={t.eventKey}
                title={t.title}
                eventKey={t.eventKey}
                mountOnEnter={t.mountOnEnter}
              >
                {t.content}
              </TabPane>
            ))}
          </StyledTabContent>
        </TabContainer>
      </Container>
      <ProfileSettingsModal
        actions={actions}
        role={profile.role}
        isProfilePublic={isProfilePublic}
        setIsProfilePublic={setIsProfilePublic}
        notifications={notifications}
        setNotifications={setNotifications}
        onHide={close}
        onSettingsModalClose={() => setSettingsModal(null)}
        show={settingsModal === "show"}
      />
    </>
  )
}
