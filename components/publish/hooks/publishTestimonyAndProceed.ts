import { DraftTestimony } from "../../db"
import { trackEvent } from "../../firebase"
import { createAppThunk } from "../../hooks"
import { getPublishMode } from "../mode"
import { setStep } from "../redux"

/** Publishes testimony and forwards the user to the correct next step */
export const publishTestimonyAndProceed = createAppThunk(
  "publish/publishTestimony",
  async (_, { dispatch, getState }) => {
    const {
      publish: {
        step,
        sync,
        draft,
        service: edit,
        ballotQuestionId,
        publication
      },
      profile: { profile }
    } = getState()

    if (step !== "publish") throw Error("must be on publish step to publish")
    if (sync === "loading" || sync === "unsaved")
      throw Error("must be synced to publish")

    const checked = DraftTestimony.check(draft)

    // Capture before publishing, since `publication` changes afterwards
    const isEdit = !!publication

    await edit?.publishTestimony.execute()

    // Cosign and conference testimony will be tracked in follow-up work
    if (edit && !checked.conferenceId && !checked.cosignOfId) {
      const mode = getPublishMode(ballotQuestionId)
      trackEvent("testimony_submitted", {
        type: mode === "ballotQuestion" ? "ballot_question" : "bill",
        target: mode === "ballotQuestion" ? ballotQuestionId! : checked.billId,
        isEdit
      })
    }
  }
)
