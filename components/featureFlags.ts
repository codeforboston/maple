import { useRouter } from "next/router"
import { z } from "zod"

export const FeatureFlags = z.object({
  /** Testimony diffing in the detail page */
  testimonyDiffing: z.boolean().default(false),
  /** Notifications and follows */
  notifications: z.boolean().default(false),
  /** Bill Tracker on Bill Details */
  billTracker: z.boolean().default(false),
  /** Follow button for organizations */
  followOrg: z.boolean().default(false),
  /** Lobbying Table */
  lobbyingTable: z.boolean().default(false),
  /** Hearings and Transcriptions **/
  hearingsAndTranscriptions: z.boolean().default(false),
  /** Phone Verification UI changes **/
  phoneVerificationUI: z.boolean().default(false),
  /** Ballot Questions feature */
  ballotQuestions: z.boolean().default(false),
  /** Legislators Page feature **/
  legislators: z.boolean().default(false),
  /** Conference committee pages and their links from bills and hearings */
  conferences: z.boolean().default(false),
  /** Conferences no longer taking input (report filed, enacted, dissolved):
   * off, they appear nowhere and their pages are not found */
  closedConferences: z.boolean().default(false),
  /** Ask MAPLE chat: its pages and API routes (no nav link). Needs the chat agent deployed */
  askMaple: z.boolean().default(false),
  /** Research briefs on bills for legislative staff (beta): the brief page, its API route and
   * the link on bill pages. Needs the chat agent deployed */
  legislatorBrief: z.boolean().default(false)
})

export type FeatureFlags = z.infer<typeof FeatureFlags>

const Env = z.union([
  z.literal("development"),
  z.literal("test"),
  z.literal("production")
])
type Env = z.infer<typeof Env>

const defaults: Record<Env, FeatureFlags> = {
  development: {
    testimonyDiffing: false,
    notifications: true,
    billTracker: true,
    followOrg: true,
    lobbyingTable: true,
    hearingsAndTranscriptions: true,
    phoneVerificationUI: true,
    ballotQuestions: false,
    legislators: true,
    conferences: true,
    closedConferences: true,
    askMaple: true,
    legislatorBrief: true
  },
  production: {
    testimonyDiffing: false,
    notifications: true,
    billTracker: false,
    followOrg: true,
    lobbyingTable: true,
    hearingsAndTranscriptions: true,
    phoneVerificationUI: false,
    ballotQuestions: false,
    legislators: false,
    conferences: true,
    closedConferences: true,
    askMaple: true,
    legislatorBrief: false
  },
  test: {
    testimonyDiffing: false,
    notifications: true,
    billTracker: false,
    followOrg: true,
    lobbyingTable: true,
    hearingsAndTranscriptions: true,
    phoneVerificationUI: true,
    ballotQuestions: false,
    legislators: false,
    conferences: true,
    closedConferences: true,
    askMaple: true,
    legislatorBrief: false
  }
}

const envName = Env.parse(
  process.env.NEXT_PUBLIC_ENV_NAME ?? process.env.NODE_ENV
)
const values = FeatureFlags.parse(defaults[envName])

// Add a function call of indirection to allow reloading values in the future
export const flags = () => values

export function useFlags() {
  const router = useRouter()
  const { query } = router

  return FeatureFlags.keyof().options.reduce((acc, flagName) => {
    if (flagName in query) {
      acc[flagName] = query[flagName] === "enabled"
    }
    return acc
  }, FeatureFlags.parse(defaults[envName]))
}
