import { useTranslation } from "next-i18next"
import { useAuth } from "../auth"
import { Col, Container, Row } from "../bootstrap"
import { TestimonyFormPanel } from "../publish"
import { PageBanner } from "../shared/PageBanner"
import { BillNumber, Styled } from "./BillNumber"
import { BillTestimonies } from "./BillTestimonies"
import BillTrackerConnectedView from "./BillTracker"
import { LobbyingBillCard } from "components/lobbying/LobbyingBillCard"
import { Committees, Hearing, Sponsors } from "./SponsorsAndCommittees"
import { Status } from "./Status"
import { Summary } from "./Summary"
import { BillProps } from "./types"
import { Back } from "components/shared/CommonComponents"
import { useFlags } from "components/featureFlags"
import { FollowBillButton } from "components/shared/FollowButton"
import { PendingUpgradeBanner } from "components/PendingUpgradeBanner"
import { ConferenceBanner } from "components/conference/ConferenceBanner"
import { ConferenceSummary } from "components/conference/types"
import { BriefLink } from "components/brief/BriefLink"
import {
  currentBallotInitiativeCommittee,
  isCurrentCourt
} from "functions/src/shared"

export const BillDetails = ({
  bill,
  conference
}: BillProps & { conference?: ConferenceSummary | null }) => {
  const { t } = useTranslation("common")

  const isPendingUpgrade = useAuth().claims?.role === "pendingUpgrade"
  const flags = useFlags()
  const { user } = useAuth()

  let isBallotMeasure = false
  const curComm = bill?.currentCommittee?.id

  if (curComm === currentBallotInitiativeCommittee) {
    isBallotMeasure = true
  }

  return (
    <>
      {isPendingUpgrade && <PendingUpgradeBanner />}
      {!isCurrentCourt(bill.court) && (
        <PageBanner>
          {t("bill.old_session", { billCourt: bill.court })}
        </PageBanner>
      )}
      {isBallotMeasure && (
        <PageBanner>{t("bill.ballot_initiative")}</PageBanner>
      )}
      <ConferenceBanner conference={conference} />

      <Container className="mt-3 mb-3">
        <Row>
          <Col>
            <Back href="/bills">{t("back_to_bills")}</Back>
          </Col>
        </Row>
        {bill.history.length > 0 ? (
          <>
            <Row className="align-items-end justify-content-start">
              <Col md={2}>
                <BillNumber bill={bill} />
              </Col>
              <Col
                xs={10}
                md={6}
                className="mb-3 ms-auto d-flex justify-content-end"
              >
                <Status bill={bill} />
              </Col>
            </Row>
            <Row className="mb-4">
              <Col xs={12} className="d-flex justify-content-end">
                {flags.notifications && user && (
                  <FollowBillButton bill={bill} />
                )}
              </Col>
            </Row>
          </>
        ) : (
          <Row>
            <Col>
              <BillNumber bill={bill} />
            </Col>
            <Col xs={6} className="d-flex justify-content-end">
              <Styled>
                {flags.notifications && user && (
                  <FollowBillButton bill={bill} />
                )}
              </Styled>
            </Col>
          </Row>
        )}
        <Row className="my-2">
          <Col>
            <Summary bill={bill} />
          </Col>
        </Row>
        <Row className="mt-4">
          <Col md={8}>
            {isBallotMeasure ? (
              <></>
            ) : (
              <Sponsors bill={bill} className="pb-1" />
            )}

            <BillTestimonies bill={bill} className="mt-4" />
            {flags.lobbyingTable && (
              <LobbyingBillCard
                court={bill.court}
                billId={bill.id}
                className="mt-4 pb-1"
              />
            )}
          </Col>
          <Col md={4}>
            {/* Level with Sponsors beside it from md up; stacked under the
                left column on a phone, the space above it is kept. */}
            <Committees bill={bill} className="mt-4 mt-md-0 pb-1" />
            <Hearing
              bill={bill}
              className="bg-secondary d-flex justify-content-center mt-4 pb-1 text-light"
            />
            <TestimonyFormPanel bill={bill} />
            {flags.legislatorBrief && (
              <BriefLink court={bill.court} billId={bill.id} className="mt-4" />
            )}
            {flags.billTracker && (
              <BillTrackerConnectedView bill={bill} className="mt-4" />
            )}
          </Col>
        </Row>
      </Container>
    </>
  )
}
