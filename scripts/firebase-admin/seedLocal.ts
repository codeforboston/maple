import * as fs from "fs"
import * as yaml from "js-yaml"
import { chunk } from "lodash"
import * as path from "path"
import { Timestamp } from "../../functions/src/firebase"
import { createMemberSearchIndex } from "../../functions/src/members/createMemberSearchIndex"
import { conferenceCountFields } from "../../functions/src/conferences/types"
import type { Testimony } from "../../functions/src/testimony/types"
import { updateTestimonyCounts } from "../../functions/src/testimony/updateTestimonyCounts"
import { script as syncConferences } from "./syncConferences"
import { Script } from "./types"

/**
 * Brings a fresh local emulator up with the conference data: the real bills and
 * members every conference file names (fetched by the functions emulator's
 * scrapers, as a scrape would), the member search index built from them, the
 * conferences themselves, and some sample testimony on one conference, some of
 * it cosigned (the functions emulator's trigger keeps the tallies), each
 * author with a profile, a couple of them private. The test accounts, with
 * their full names, come from the emulator's exported data. Local only.
 *
 *   yarn emulators:start          # in another terminal, from a clean start
 *   yarn firebase-admin run-script seedLocal --env local
 */
const COURT = 194
const SAMPLE = "student-learning-and-mental-health"
/** How long the scrapers may go without bringing anything new in. */
const WAIT_MS = 300_000
/** Ids per scraper batch. A batch runs as one function call, its ids fetched
 * one after another, and is cut off after 240s for bills (300s for members). A
 * bill whose PDF text cannot be fetched takes about 30s, so a small batch
 * finishes in time. The emulator runs the batches mostly one at a time. */
const PER_BATCH = 4
/** The sample authors whose profiles are private. */
const PRIVATE = new Set(["seed-conference-2", "seed-cosign-1"])

const sample: [string, string, Testimony["position"], string][] = [
  [
    "Sam Okafor",
    "user",
    "passSenateVersion",
    "The Senate version gives districts a year longer. That matters for small districts like mine."
  ],
  [
    "Rep. Ellis Park",
    "legislator",
    "passHouseVersion",
    "As a member of the House I ask the committee to hold to the House text on enforcement dates."
  ],
  [
    "Dana Whitlock",
    "user",
    "passNothing",
    "Neither bill does what its sponsors say. I would rather the conference let both lapse."
  ],
  [
    "Example Statewide Coalition",
    "organization",
    "passSomething",
    "An organization account files under its own name. This one asks the conference to reach agreement without saying which chamber's text should win."
  ],
  [
    "Jordan Marsh",
    "user",
    "passHouseVersion",
    "An individual writes a few sentences about why the outcome matters to them, and it appears here with their name and the date."
  ],
  [
    "Fight for the Future",
    "organization",
    "passSenateVersion",
    "Our coalition continues to oppose any legislation that requires online age checks.\n\nHowever, the Senate bill, as amended, is the better of the two texts."
  ],
  [
    "Massachusetts Medical Society",
    "organization",
    "passSomething",
    "Dear Members of the Conference Committee:\n\nOn behalf of the over 22,000 members of the Massachusetts Medical Society, I write to convey our support of legislation to establish reasonable limits on student smartphone use during the school day. We urge you to report a bill that includes clear exceptions for medical need."
  ]
]

/** Cosigns of the sample testimony above, by its index: with a note, and
 * without one. Each cosigner's districts are what the tally counts. */
const cosigns: [number, string, string, string, string][] = [
  [
    6,
    "Priya Nair",
    "I'm a school nurse, and the medical exceptions are what matter most to me.",
    "First Middlesex",
    "Fifth Middlesex"
  ],
  [6, "Tomás Reyes", "", "Second Suffolk", "Eighth Suffolk"],
  [
    6,
    "Hannah Cole",
    "My son carries a glucose monitor on his phone.",
    "First Middlesex",
    "Fourth Middlesex"
  ],
  [5, "Lee Brandt", "", "Third Essex", "Ninth Essex"],
  [
    6,
    "Rosa Iglesias",
    "Teachers at our middle school spend the first ten minutes of every class collecting phones.",
    "Second Suffolk",
    "Eighth Suffolk"
  ],
  [
    6,
    "Owen Park",
    "Exceptions should cover students who translate for their parents.",
    "First Worcester",
    "Thirteenth Worcester"
  ]
]

export const script: Script = async ctx => {
  const { env, db } = ctx
  if (env !== "local") throw Error("only local supported")

  const dir = path.resolve(process.cwd(), "conferences", `${COURT}`)
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".yaml"))
  const bills = new Set<string>()
  const members = new Set<string>()
  for (const f of files) {
    const c: any = yaml.load(fs.readFileSync(path.join(dir, f), "utf8"))
    bills.add(c.senateBillId).add(c.houseBillId)
    if (c.reportBillId) bills.add(c.reportBillId)
    c.conferees.forEach((m: any) => members.add(m.memberCode))
  }

  const want = [
    ...[...bills].map(id => `generalCourts/${COURT}/bills/${id}`),
    ...[...members].map(id => `generalCourts/${COURT}/members/${id}`)
  ]
  const findMissing = async () => {
    const snaps = await db.getAll(...want.map(p => db.doc(p)), {
      fieldMask: []
    })
    return snaps.filter(s => !s.exists).map(s => s.ref)
  }

  // The scrapers run in the functions emulator and write the real documents.
  // Only what is missing is queued, so a rerun picks up where one stopped.
  let missing = await findMissing()
  for (const name of ["bills", "members"]) {
    const ids = missing.filter(r => r.parent.id === name).map(r => r.id)
    await Promise.all(
      chunk(ids, PER_BATCH).map(ids =>
        db.collection(`/scrapers/${name}/batches`).add({ court: COURT, ids })
      )
    )
  }
  console.log(`queued ${missing.length} of ${want.length} bills and members`)

  let lastArrival = Date.now()
  while (missing.length) {
    if (Date.now() - lastArrival > WAIT_MS)
      throw Error(
        `${missing.length} bills or members still missing after waiting`
      )
    process.stdout.write(`\rwaiting on the scrapers: ${missing.length} left   `)
    await new Promise(r => setTimeout(r, 3000))
    const left = await findMissing()
    if (left.length < missing.length) lastArrival = Date.now()
    missing = left
  }
  console.log("\nbills and members are in")

  // Scheduled jobs never fire in the emulator, and triggerPubsubFunction does
  // not reach them, so run the index job's handler here.
  await createMemberSearchIndex.run({ scheduleTime: new Date().toISOString() })

  await syncConferences(ctx)

  const conference = `generalCourts/${COURT}/conferences/${SAMPLE}`
  const { canonicalBillId, title } = (await db.doc(conference).get()).data()!
  const day = 86_400_000
  let at = Date.now() - (sample.length + cosigns.length) * day
  // Each author has a profile, so their names link to it where it is public;
  // one input's author and one cosigner are private, and are not linked. What
  // publishing writes follows from it, as publishTestimony writes it.
  const publish = (
    uid: string,
    id: string,
    name: string,
    role: string,
    fields: Record<string, unknown>
  ) => {
    at += day
    const isPublic = !PRIVATE.has(uid)
    const profile = db.doc(`profiles/${uid}`).set({
      fullName: name,
      displayName: name,
      role,
      public: isPublic
    })
    const testimony = db.doc(`users/${uid}/publishedTestimony/${id}`).set({
      id,
      authorUid: uid,
      billId: canonicalBillId,
      court: COURT,
      billTitle: title,
      version: 1,
      authorDisplayName: isPublic ? name : "private",
      fullName: name,
      authorRole: role,
      public: isPublic,
      conferenceId: SAMPLE,
      ballotQuestionId: null,
      cosignOfId: null,
      cosignOfAuthorUid: null,
      publishedAt: Timestamp.fromMillis(at),
      updatedAt: Timestamp.fromMillis(at),
      firstPublishedAt: Timestamp.fromMillis(at),
      ...fields
    })
    return Promise.all([profile, testimony])
  }
  // The parents land before their cosigns, whose tally reads them.
  await Promise.all(
    sample.map(([name, role, position, content], i) =>
      publish(
        `seed-conference-${i}`,
        `seed-conference-testimony-${i}`,
        name,
        role,
        { position, content }
      )
    )
  )
  await Promise.all(
    cosigns.map(([of, name, content, senate, house], i) =>
      publish(`seed-cosign-${i}`, `seed-cosign-${i}`, name, "user", {
        position: sample[of][2],
        content,
        cosignOfId: `seed-conference-testimony-${of}`,
        cosignOfAuthorUid: `seed-conference-${of}`,
        senatorDistrict: senate,
        representativeDistrict: house
      })
    )
  )
  // Publishing keeps the conference's counts; these were written directly, so
  // set them to match. A cosign counts under its parent's position.
  await db.doc(conference).update(
    [
      ...sample.map(([, , position]) => position),
      ...cosigns.map(([of]) => sample[of][2])
    ].reduce(
      (counts, position) =>
        updateTestimonyCounts(conferenceCountFields, counts, undefined, {
          position
        }),
      {}
    )
  )
  console.log(
    `seeded ${sample.length} sample testimonies and ${cosigns.length} cosigns on ${SAMPLE}`
  )
}
