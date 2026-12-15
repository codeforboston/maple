import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { Container, Row, Col } from "../../bootstrap"
import { DescrContainer, SectionContainer } from "../../shared/CommonComponents"
import LearnBreadcrumb from "../../learn/LearnBreadcrumb"
import LearnHeader from "../../learn/LearnHeader"
import LearnLayout from "../../learn/LearnLayout"

// Same body type and list spacing as the How MAPLE Uses AI page
// (about/MapleAI). DescrContainer is shared, so override locally rather than
// editing the shared component.
const TestimonyBody = styled(Container)`
  ${DescrContainer} {
    font-size: var(--learn-small-text, 0.9375rem);
    line-height: 1.5;
  }

  ul {
    margin-bottom: 0;
    padding-left: 1.25rem;
  }
`

export const TestimonyInThe21stCentury = () => {
  const { t } = useTranslation(["testimony21stCentury", "common"])
  const points = t("points", { returnObjects: true }) as string[]

  return (
    <LearnLayout width="medium">
      <LearnBreadcrumb
        section={t("breadcrumb")}
        eyebrow={t("common:about")}
        withoutHome
      />
      <LearnHeader
        title={t("title")}
        titleSize="2.25rem"
        subheadMaxWidth="none"
      />
      <TestimonyBody className="px-0">
        <Row>
          <Col className="pt-3 pb-4">
            <SectionContainer>
              <DescrContainer className="py-4 px-4">
                <ul>
                  {points.map((text, i) => (
                    <li
                      key={i}
                      className={i < points.length - 1 ? "pb-3" : undefined}
                    >
                      {text}
                    </li>
                  ))}
                </ul>
              </DescrContainer>
            </SectionContainer>
          </Col>
        </Row>
      </TestimonyBody>
    </LearnLayout>
  )
}

export default TestimonyInThe21stCentury
