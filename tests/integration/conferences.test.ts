import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { testDb, terminateFirebase } from "../testUtils"
import { createNewBill, deleteBill } from "./common"
import { script } from "../../scripts/firebase-admin/syncConferences"
import {
  getConferenceForBill,
  getConferenceForHearing,
  listConferences
} from "../../components/db/conferences"

const FIXTURES_DIR = path.resolve(__dirname, "../fixtures/conferences")
const COURT = 194
const conference = (id: string) =>
  testDb.doc(`generalCourts/${COURT}/conferences/${id}`)

let dir: string
const run = (extra: object = {}) =>
  script({
    db: testDb,
    args: { env: "local", argv: [], dir, ...extra }
  } as any)

const editFixture = (from: string, to: string) => {
  const file = path.join(dir, "194/test-conference.yaml")
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace(from, to))
}

/** Edits the fixture and hands back the edit that undoes it. */
const changeFixture = (from: string, to: string) => {
  editFixture(from, to)
  return () => editFixture(to, from)
}

/** The fixture's two questions, each given the lines under its heading. */
const DIFFERENCES = [
  "  - heading: Social media ban",
  "  - heading: Device lockout pilot"
]
const resolveFixture = (...lines: string[][]) => {
  const undo = lines.map((l, i) =>
    changeFixture(
      DIFFERENCES[i],
      [DIFFERENCES[i], ...l.map(x => `    ${x}`)].join("\n")
    )
  )
  return () => undo.forEach(u => u())
}
const enactFixture = () =>
  changeFixture("status: appointed", "status: enacted\nreportBillId: H9902")

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "conferences-"))
  fs.cpSync(FIXTURES_DIR, dir, { recursive: true })
  await Promise.all([
    createNewBill({ id: "S9901" }),
    createNewBill({ id: "H9901" }),
    // A document from a conference no longer in YAML
    conference("stale-conference").set({ id: "stale-conference", court: COURT })
  ])
})

afterAll(async () => {
  await Promise.all([
    deleteBill("S9901"),
    deleteBill("H9901"),
    conference("test-conference").delete(),
    conference("stale-conference").delete()
  ])
  fs.rmSync(dir, { recursive: true, force: true })
  await terminateFirebase()
})

it("writes the document from YAML", async () => {
  const plan = await run()
  expect(plan.warnings).toEqual(
    expect.arrayContaining([expect.stringContaining("member TST1 not found")])
  )
  expect(plan.warnings).not.toEqual(
    expect.arrayContaining([expect.stringContaining("bills")])
  )

  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("Test conference committee")
  expect(doc?.name).toBe("Test Conference")
  expect(doc?.conferees.map((c: any) => c.chair === true)).toEqual([
    true,
    false,
    false,
    true,
    false,
    false
  ])
  expect(doc?.senateBillId).toBe("S9901")
  expect(doc?.houseBillId).toBe("H9901")
  expect(doc?.hearingIds).toEqual(["hearing-9901"])
  expect(doc?.gist).toBe(
    "This bill regulates how students use technology in schools."
  )
  expect(doc?.differences).toHaveLength(2)
  expect(doc?.differences[0].source.organisation).toBe("Example Gazette")
  expect(doc?.differences[1]).not.toHaveProperty("senate")
  expect(doc?.differences[1].notes["device lockout technology"]).toHaveLength(2)
  expect(doc?.similarities).toHaveLength(1)
  expect(doc?.passSenateVersionCount).toBe(0)
  expect(doc?.covered).toBe(true)
  expect(doc).not.toHaveProperty("reportBillId")
})

it("is found from either bill without a pointer on the bill", async () => {
  const bill = await testDb.doc(`generalCourts/${COURT}/bills/S9901`).get()
  expect(bill.data()).not.toHaveProperty("conferenceId")
  expect((await getConferenceForBill(COURT, "S9901"))?.id).toBe(
    "test-conference"
  )
  expect((await getConferenceForBill(COURT, "H9901"))?.id).toBe(
    "test-conference"
  )
  expect(await getConferenceForBill(COURT, "H0000")).toBeUndefined()
  expect((await listConferences(COURT)).map(c => c.id)).toContain(
    "test-conference"
  )
})

it("is found from a hearing it links", async () => {
  expect((await getConferenceForHearing(COURT, "hearing-9901"))?.id).toBe(
    "test-conference"
  )
  expect(await getConferenceForHearing(COURT, "hearing-0000")).toBeUndefined()
})

it("deletes documents that are no longer in YAML", async () => {
  expect((await conference("stale-conference").get()).exists).toBe(false)
})

it("keeps the runtime counts across a resync", async () => {
  await conference("test-conference").update({ passSenateVersionCount: 5 })
  await run()
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.passSenateVersionCount).toBe(5)
  expect(doc?.title).toBe("Test conference committee")
})

it("writes nothing on a dry run", async () => {
  await conference("test-conference").update({ title: "edited by hand" })
  const plan = await run({ dryRun: true })
  expect(plan.set).toHaveLength(1)
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("edited by hand")
})

it("warns about a bill that has not been scraped", async () => {
  editFixture("houseBillId: H9901", "houseBillId: H9999")
  const plan = await run({ dryRun: true })
  expect(plan.warnings).toEqual(
    expect.arrayContaining([expect.stringContaining("bills/H9999 not found")])
  )
})

it("refuses a canonical bill that is neither of the pair", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  editFixture("canonicalBillId: S9901", "canonicalBillId: S0000")
  await expect(run()).rejects.toThrow(/nothing written/)
  expect(errors).toHaveBeenCalledWith(
    expect.stringContaining("canonicalBillId")
  )
  errors.mockRestore()
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("edited by hand")
  editFixture("canonicalBillId: S0000", "canonicalBillId: S9901")
})

it("refuses a file whose name or folder disagrees with its id or court", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  editFixture("id: test-conference", "id: renamed-conference")
  await expect(run()).rejects.toThrow(/nothing written/)
  editFixture("id: renamed-conference", "id: test-conference")
  editFixture("court: 194", "court: 195")
  await expect(run()).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining("belongs at 194/renamed-conference.yaml"),
    expect.stringContaining("belongs at 195/test-conference.yaml")
  ])
  errors.mockRestore()
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("edited by hand")
  editFixture("court: 195", "court: 194")
})

it("refuses a key the schema does not have", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  editFixture("status: appointed", "status: appointed\nhearingID: hearing-9901")
  await expect(run()).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining("unknown field(s) hearingID")
  ])
  errors.mockRestore()
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("edited by hand")
  editFixture("\nhearingID: hearing-9901", "")
})

it("refuses a report bill on an appointed conference", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  editFixture("status: appointed", "status: appointed\nreportBillId: H9902")
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining("reportBillId on an appointed conference")
  ])
  errors.mockRestore()
  editFixture("\nreportBillId: H9902", "")
})

it("takes a report bill once the report is filed, and warns if it is missing", async () => {
  const resolved = [
    ["outcome: house", "addressedBy: house", "edited: One word cut"],
    ["outcome: dropped", "addressedBy: house", "law: Not in the law."]
  ]
  const reopen = enactFixture()
  const unresolve = resolveFixture(...resolved)
  const plan = await run({ dryRun: true })
  expect(plan.warnings).toEqual(
    expect.arrayContaining([expect.stringContaining("bills/H9902 not found")])
  )
  unresolve()
  reopen()
})

it("takes a report with none of its questions resolved yet", async () => {
  const reopen = enactFixture()
  const plan = await run({ dryRun: true })
  expect(plan.set).toEqual([
    `generalCourts/${COURT}/conferences/test-conference`
  ])
  reopen()
})

it("asks how every question was resolved once one says", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const reopen = enactFixture()
  const unresolve = resolveFixture(["outcome: house", "addressedBy: house"])
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining(
      "differences[1]: outcome and addressedBy on every question, or on none"
    )
  ])
  errors.mockRestore()
  unresolve()
  reopen()
})

it("refuses a resolution on a question with no outcome on any", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const reopen = enactFixture()
  const unresolve = resolveFixture(["law: Not in the law."])
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining("differences[0]: law without an outcome on any")
  ])
  errors.mockRestore()
  unresolve()
  reopen()
})

it("takes the dates and the act only on a status they can be true of", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const undo = changeFixture(
    "status: appointed",
    [
      "status: appointed",
      'passedOn: "Dec. 10"',
      'signedOn: "2026-12-17"',
      "chapter: Chapter 1 of the Acts of 2026",
      "endedNote: The session ended."
    ].join("\n")
  )
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining('passedOn must be a date, "YYYY-MM-DD"'),
    expect.stringContaining("passedOn without a reportBillId"),
    expect.stringContaining("signedOn on a conference that isn't enacted"),
    expect.stringContaining("chapter on a conference that isn't enacted"),
    expect.stringContaining("endedNote on a conference that isn't dissolved")
  ])
  errors.mockRestore()
  undo()
})

it("refuses an outcome before the report is filed", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const unresolve = resolveFixture(["outcome: house", "addressedBy: house"])
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining(
      "differences[0]: outcome, addressedBy before a report is filed"
    )
  ])
  errors.mockRestore()
  unresolve()
})

it("refuses an outcome at odds with which bills took the question up", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const resolved = [
    ["outcome: modified", "addressedBy: house", "edited: One word cut"],
    ["outcome: new", "addressedBy: house"]
  ]
  const reopen = enactFixture()
  const unresolve = resolveFixture(...resolved)
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining(
      "differences[0]: edited goes only with senate, house or combined"
    ),
    expect.stringContaining(
      "differences[1]: outcome new goes with addressedBy neither"
    )
  ])
  errors.mockRestore()
  unresolve()
  reopen()
})

it("refuses a key the schema does not have at any depth", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  const unresolve = resolveFixture(["outcom: house"])
  const unsource = changeFixture(
    'publishedAt: "2026-09-01"',
    'publishedAt: "2026-09-01"\n      publisher: Example Gazette'
  )
  await expect(run({ dryRun: true })).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual([
    expect.stringContaining(
      "unknown field(s) differences[0].outcom, differences[0].source.publisher"
    )
  ])
  errors.mockRestore()
  unsource()
  unresolve()
})

it("refuses Senate and House bill ids that are swapped", async () => {
  const errors = jest.spyOn(console, "error").mockImplementation(() => {})
  editFixture("senateBillId: S9901", "senateBillId: HSWAP")
  editFixture("houseBillId: H9901", "houseBillId: S9901")
  editFixture("senateBillId: HSWAP", "senateBillId: H9901")
  await expect(run()).rejects.toThrow(/nothing written/)
  expect(errors.mock.calls.flat()).toEqual(
    expect.arrayContaining([
      expect.stringContaining("senateBillId must be an S bill")
    ])
  )
  errors.mockRestore()
  const doc = (await conference("test-conference").get()).data()
  expect(doc?.title).toBe("edited by hand")
})
