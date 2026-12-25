import { useTranslation } from "next-i18next"
import { useEffect, useState } from "react"
import { useForm } from "react-hook-form"

import { Form } from "../../bootstrap"
import { Profile, ProfileHook, useProfile } from "../../db"
import Input from "../../forms/Input"
import { SubmitButton } from "../LegislatorComponents"
import { SidebarBlock, SidebarTitle } from "../LegislatorSidebar"

import { useAuth } from "components/auth"
import { Linked } from "components/shared/Linked"

type UpdateProfileBiography = {
  aboutYou: string
}

type Props = {
  profile: Profile
  actions: ProfileHook
  uid?: string
  setFormUpdated?: any
  className?: string
}

async function updateBiography(
  { actions }: Props,
  data: UpdateProfileBiography
) {
  const { updateAbout } = actions

  await updateAbout(data.aboutYou)
}

export function Biography({
  court,
  legislatorData,
  legislatorId,
  memberCode
}: {
  court: number
  legislatorData: any[]
  legislatorId: string
  memberCode: string
}) {
  const { user } = useAuth()
  const uid = user?.uid

  let pageOwner = false
  if (uid === legislatorId) {
    pageOwner = true
  }

  const userResult = useProfile()

  if (userResult.profile && pageOwner) {
    // the user is the legislator who owns this page
    // therefore they get edit privledges
    return (
      <EditableBiography
        actions={userResult}
        court={court}
        memberCode={memberCode}
        profile={userResult.profile}
      />
    )
  }

  // the user is not the legislator who owns this page
  // therefore they get read-only privledges
  return <ReadonlyBiography legislatorData={legislatorData} />
}

function EditableBiography({
  actions,
  court,
  memberCode,
  profile
}: {
  actions: ProfileHook
  court: number
  memberCode: string
  profile: Profile
}) {
  const {
    register,
    formState: { errors, isDirty },
    handleSubmit
  } = useForm<UpdateProfileBiography>()

  const { about }: Profile = profile

  const onSubmit = handleSubmit(async update => {
    await updateBiography({ profile, actions }, update)
    location.assign(`/legislators/${court}/${memberCode}`)
    setFormUpdated(false)
  })

  const { t } = useTranslation("legislators")
  const [formUpdated, setFormUpdated] = useState(false)

  useEffect(() => {
    setFormUpdated(isDirty)
  }, [isDirty, setFormUpdated])

  return (
    <SidebarBlock>
      <Form onSubmit={onSubmit}>
        <div className={`d-flex justify-content-between`}>
          <SidebarTitle className={`align-self-center d-inline my-1`}>
            {t("biography")}
          </SidebarTitle>
          <SubmitButton
            type="submit"
            className={`btn btn-primary d-inline m-1 w-auto`}
            disabled={!formUpdated}
          >
            {t("submit")}
          </SubmitButton>
        </div>
        <Input
          as="textarea"
          {...register("aboutYou")}
          style={{ fontSize: "11px", height: "10rem" }}
          className="mt-3"
          label={t("editBio")}
          defaultValue={about ? about : t("addBio")}
        />
      </Form>
    </SidebarBlock>
  )
}

function ReadonlyBiography({ legislatorData }: { legislatorData: any[] }) {
  const { t } = useTranslation("legislators")

  return (
    <SidebarBlock>
      <SidebarTitle className={`my-1`}>{t("biography")}</SidebarTitle>
      <div style={{ whiteSpace: "pre-wrap" }}>
        {legislatorData[0]?.about ? (
          <Linked text={legislatorData[0].about} />
        ) : (
          t("notClaimed")
        )}
      </div>
    </SidebarBlock>
  )
}
