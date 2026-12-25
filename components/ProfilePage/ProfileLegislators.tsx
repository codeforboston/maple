import { useEffect, useState } from "react"
import { ProfileMember } from "../db"
import { LabeledIcon, TitledSectionCard } from "../shared"
import { Card as MapleCard } from "components/Card"
import { useTranslation } from "next-i18next"
import { currentGeneralCourt } from "functions/src/shared"
import { flags } from "components/featureFlags"
import {
  External,
  Internal,
  legislatureMemberUrl,
  maple
} from "components/links"

type ProfileMemberPlus = (ProfileMember & { title: string }) | undefined

const DisplayLegislator = ({
  legislator
}: {
  legislator?: ProfileMemberPlus
}) => {
  const [idphoto, setIdphoto] = useState<string>("/leaf.svg")
  const { t } = useTranslation("profile")

  useEffect(() => {
    setIdphoto(
      `https://malegislature.gov/Legislators/Profile/170/${legislator?.id}.jpg`
    )
  }, [legislator?.id])

  if (!legislator) return <div>{t("content.noLegislatorInfo")}</div>

  const icon = (
    <LabeledIcon
      idImage={idphoto}
      mainText={legislator.title}
      subText={legislator.name}
    />
  )
  // Nowhere to send the reader without a member code.
  if (!legislator.id) return icon
  // MAPLE's own legislator pages are behind the `legislators` flag
  // (pages/legislators/[court]/[memberCode].tsx sends readers to the 404 page
  // while it is off). Until they are public, the legislature's page.
  return flags().legislators ? (
    <Internal
      href={maple.legislator({
        court: currentGeneralCourt,
        memberCode: legislator.id
      })}
      className="text-decoration-none"
    >
      {icon}
    </Internal>
  ) : (
    <External
      plain
      href={legislatureMemberUrl(legislator.id)}
      className="text-decoration-none"
    >
      {icon}
    </External>
  )
}

type ProfileLegislatorsProps = {
  rep?: ProfileMember
  senator?: ProfileMember
  className?: string
}

export function ProfileLegislators({
  rep,
  senator,
  className
}: ProfileLegislatorsProps) {
  const { t } = useTranslation("profile")
  return (
    <TitledSectionCard
      title={t("legislators").toString()}
      className={className}
    >
      <div>
        <DisplayLegislator
          legislator={
            { ...rep, title: t("representative") } as ProfileMemberPlus
          }
        />
        <DisplayLegislator
          legislator={{ ...senator, title: t("senator") } as ProfileMemberPlus}
        />
      </div>
    </TitledSectionCard>
  )
}
