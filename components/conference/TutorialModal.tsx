import { Trans, useTranslation } from "next-i18next"
import styled from "styled-components"
import { Modal } from "../bootstrap"
import { TUTORIAL_POSTER, TUTORIAL_VIDEO } from "./ConferenceTutorial"

const Title = styled(Modal.Title)`
  font-weight: 700;

  *:root & {
    font-family: var(--maple-font-heading);
  }
`

const Body = styled(Modal.Body)`
  video {
    display: block;
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    background: var(--maple-brand-primary-strong);
    border: 1px solid var(--maple-surface-border);
    border-radius: var(--maple-radius-xl);
  }
`

export function TutorialModal({
  show,
  onHide
}: {
  show: boolean
  onHide: () => void
}) {
  const { t } = useTranslation("conferences")
  return (
    <Modal show={show} onHide={onHide} size="xl" centered>
      <Modal.Header closeButton>
        <Title>{t("tutorial.title")}</Title>
      </Modal.Header>
      <Body>
        <video
          controls
          autoPlay
          muted
          playsInline
          preload="metadata"
          poster={TUTORIAL_POSTER}
          aria-label={t("tutorial.video_label")}
        >
          <source src={TUTORIAL_VIDEO} type="video/mp4" />
          <Trans
            t={t}
            i18nKey="tutorial.unsupported"
            components={{ 1: <a href={TUTORIAL_VIDEO} /> }}
          />
        </video>
      </Body>
    </Modal>
  )
}
