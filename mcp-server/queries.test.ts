const collection = jest.fn()
const collectionGroup = jest.fn()
const doc = jest.fn()
jest.mock("firebase-admin", () => ({
  firestore: () => ({ collection, collectionGroup, doc })
}))
jest.mock("@google-cloud/aiplatform", () => ({
  PredictionServiceClient: class {
    predict = async () => [{ predictions: [{ embeddings: { values: [1] } }] }]
  },
  helpers: { toValue: (v: unknown) => v, fromValue: (v: unknown) => v }
}))

import {
  billIdsIn,
  clockTime,
  districtKey,
  excerptAround,
  findLegislators,
  getBillStatus,
  getBillVotes,
  getHearing,
  getHearingTranscript,
  getSponsoredBills,
  latestRollCalls,
  listSponsors,
  nameMatches,
  replacementIn,
  searchBills,
  searchHearingTranscripts,
  searchHearings,
  searchTerms
} from "./queries"

const bills = (...names: (string | undefined)[]) => {
  const docs = names.map(name => ({ get: () => name }))
  return { empty: !docs.length, docs }
}

test("queries default to the newest court with bills, without the MCP SDK", async () => {
  delete process.env.CURRENT_COURT
  const selected: string[][] = []
  collection.mockImplementation((path: string) =>
    path === "generalCourts"
      ? { listDocuments: async () => [{ id: "194" }, { id: "195" }] }
      : {
          select: (...fields: string[]) => {
            selected.push(fields)
            const result = async () =>
              path.includes("195")
                ? bills()
                : bills("Jane Doe", undefined, "Adam Roe", "Jane Doe")
            return { get: result, limit: () => ({ get: result }) }
          }
        }
  )
  expect(await listSponsors({})).toEqual(["Adam Roe", "Jane Doe"])
  expect(collection).toHaveBeenCalledWith("generalCourts/194/bills")
  expect(selected).toContainEqual(["content.PrimarySponsor.Name"])
  await expect(listSponsors({ court: "194" })).rejects.toThrow()
})

test("bill numbers in a search: the forms people type", () => {
  expect(billIdsIn("What does H.4746 do?")).toEqual(["H4746"])
  expect(billIdsIn("compare S 2619 with h4746 and House Bill 78")).toEqual([
    "S2619",
    "H4746",
    "H78"
  ])
  expect(billIdsIn("Senate bill no. 33, docket HD1234")).toEqual([
    "S33",
    "HD1234"
  ])
  expect(
    billIdsIn("section 5 of chapter 93M, 100,000 consumers, H2O, is 5")
  ).toEqual([])
})

test("search_bills: a bill named by number comes first, once", async () => {
  process.env.CURRENT_COURT = "194"
  const bill = (id: string, distance?: number) => ({
    id,
    exists: id !== "H9999",
    ref: { path: `generalCourts/194/bills/${id}` },
    data: () => ({ court: 194, content: { Title: `Bill ${id}` } }),
    get: (field: string) => (field === "distance" ? distance : undefined)
  })
  collection.mockImplementation(() => ({
    doc: (id: string) => ({ get: async () => bill(id) }),
    findNearest: () => ({
      get: async () => ({ docs: [bill("H100", 0.2), bill("H4746", 0.4)] })
    })
  }))

  const hits = (await searchBills({
    query: "What do H.4746 and H.9999 do?",
    limit: 5
  })) as any[]

  expect(hits.map(h => h.id)).toEqual(["H4746", "H100"])
  expect(hits[0].relevanceScore).toBeNull()
  delete process.env.CURRENT_COURT
})

// --- An in-memory Firestore for the direct reads ------------------------------
// Each test uses its own court number: the queries cache per court.

const store = new Map<string, any>()
const field = (data: any, path: string) =>
  path.split(".").reduce((o, k) => o?.[k], data)
const snap = (path: string): any => {
  const data = store.get(path)
  return {
    id: path.split("/").pop(),
    exists: data !== undefined,
    data: () => data,
    get: (f: string) => field(data, f),
    ref: { path, collection: (c: string) => coll(`${path}/${c}`) }
  }
}
// Timestamps and Dates compare by time, as Firestore compares them.
const ms = (v: any) =>
  v?.toDate ? v.toDate().getTime() : v instanceof Date ? v.getTime() : v
const matches = (value: any, op: string, v: any) => {
  const [a, b] = [ms(value), ms(v)]
  if (op === "in") return v.includes(value)
  if (op === ">=") return a >= b
  if (op === "<=") return a <= b
  if (op === "<") return a < b
  return value === v
}
const coll = (path: string): any =>
  group(
    k => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"),
    path
  )
/** Every document in a collection of this name, wherever it is. */
const groupOf = (name: string): any =>
  group(k => k.split("/").slice(-2, -1)[0] === name)
const group = (inGroup: (key: string) => boolean, path?: string): any => {
  const query = (
    filters: [string, string, any][],
    max?: number,
    order?: string
  ): any => ({
    where: (f: string, op: string, v: any) =>
      query([...filters, [f, op, v]], max, order),
    orderBy: (f: string) => query(filters, max, f),
    // Search by meaning: nearest first, by a distance the test stores.
    findNearest: ({ limit }: { limit: number }) =>
      query(filters, limit, "distance"),
    limit: (n: number) => query(filters, n, order),
    select: () => query(filters, max, order),
    get: async () => {
      const docs = [...store.keys()]
        .filter(inGroup)
        .map(snap)
        .filter(d => filters.every(([f, op, v]) => matches(d.get(f), op, v)))
        .sort((a, b) => (order ? ms(a.get(order)) - ms(b.get(order)) : 0))
        .slice(0, max ?? Infinity)
      return { empty: !docs.length, size: docs.length, docs }
    }
  })
  return {
    doc: (id: string) => ({ get: async () => snap(`${path}/${id}`) }),
    ...query([])
  }
}
const useStore = (docs: Record<string, any>) => {
  store.clear()
  for (const [k, v] of Object.entries(docs)) store.set(k, v)
  collection.mockImplementation(coll)
  collectionGroup.mockImplementation(groupOf)
  doc.mockImplementation((p: string) => ({ get: async () => snap(p) }))
}
const bill = (id: string, history: [string, string][], extra = {}) => ({
  court: 0,
  content: { Title: `Bill ${id}`, PrimarySponsor: { Name: "Jane Doe" } },
  history: history.map(([Date, Action]) => ({
    Date,
    Branch: "Senate",
    Action
  })),
  ...extra
})

test("the bill an action hands a bill on to", () => {
  expect(replacementIn("Accompanied a new draft, see S2549")).toBe("S2549")
  expect(replacementIn("New draft substituted, see S2561")).toBe("S2561")
  expect(replacementIn("Reprinted, as amended, see S2581")).toBe("S2581")
  expect(replacementIn("Accompanied S2619")).toBe("S2619")
  // H.4746 is the new draft of these, not handed on to them.
  expect(
    replacementIn("New draft of H78, H80, H86, H96, H103 and H104")
  ).toBeNull()
  expect(
    replacementIn("Referred to the committee on Ways and Means")
  ).toBeNull()
})

test("get_bill follows new drafts to the bill in conference", async () => {
  useStore({
    "generalCourts/301/bills/S333": bill("S333", [
      ["2025-03-10", "Referred to the committee on Education"],
      ["2025-07-01", "Accompanied a new draft, see S2549"]
    ]),
    "generalCourts/301/bills/S2549": bill("S2549", [
      ["2025-07-01", "New draft substituted, see S2561"]
    ]),
    "generalCourts/301/bills/S2561": bill("S2561", [
      ["2025-07-31", "Reprinted, as amended, see S2581"]
    ]),
    "generalCourts/301/bills/S2581": bill("S2581", [
      ["2025-07-31", "Passed to be engrossed"],
      ["2026-02-02", "Committee of conference appointed"]
    ]),
    "generalCourts/301/conferences/phones": {
      id: "phones",
      name: "Phone-Free Schools",
      title: "An Act to promote student learning and mental health",
      status: "appointed",
      senateBillId: "S2581",
      houseBillId: "H5001",
      conferees: [
        { memberCode: "J_D1", branch: "Senate", chair: true },
        { memberCode: "R_A2", branch: "House" }
      ]
    },
    "generalCourts/301/members/J_D1": { content: { Name: "Jane Doe" } },
    "generalCourts/301/members/R_A2": { content: { Name: "Adam Roe" } }
  })
  const status = await getBillStatus({ billId: "S333", court: 301 })
  expect(status!.bill.latestAction!.action).toBe(
    "Accompanied a new draft, see S2549"
  )
  expect(status!.laterVersions.map(b => b.id)).toEqual([
    "S2549",
    "S2561",
    "S2581"
  ])
  expect(status!.laterVersions[2].testifyUrl).toBe(
    "/submit-testimony?billId=S2581&court=301&step=position"
  )
  expect(status!.conference).toEqual({
    name: "Phone-Free Schools",
    status: "appointed",
    senateBillId: "S2581",
    houseBillId: "H5001",
    reportBillId: null,
    conferees: [
      { name: "Jane Doe", branch: "Senate", chair: true },
      { name: "Adam Roe", branch: "House", chair: false }
    ],
    mapleUrl: "/conferences/301/phones"
  })
  expect(await getBillStatus({ billId: "S9999", court: 301 })).toBeNull()
})

test("get_bill stops on a loop and on a bill MAPLE doesn't have", async () => {
  useStore({
    "generalCourts/302/bills/H1": bill("H1", [
      ["2025-01-01", "Accompanied H2"]
    ]),
    "generalCourts/302/bills/H2": bill("H2", [
      ["2025-01-02", "Accompanied H1"]
    ]),
    "generalCourts/302/bills/H3": bill("H3", [
      ["2025-01-03", "Accompanied H404"]
    ])
  })
  const loop = await getBillStatus({ billId: "H1", court: 302 })
  expect(loop!.laterVersions.map(b => b.id)).toEqual(["H2"])
  expect(loop!.conference).toBeNull()
  const missing = await getBillStatus({ billId: "H3", court: 302 })
  expect(missing!.laterVersions).toEqual([])
})

test("names match as people type them", () => {
  expect(nameMatches("Pat Jehlen", "Patricia D. Jehlen")).toBe(true)
  expect(nameMatches("jehlen", "Patricia D. Jehlen")).toBe(true)
  expect(nameMatches("Montano", "Samantha Montaño")).toBe(true)
  expect(nameMatches("Pat Jones", "Patricia D. Jehlen")).toBe(false)
  expect(nameMatches("", "Patricia D. Jehlen")).toBe(false)
})

test("get_sponsored_bills: one sponsor's bills, newest action first; several matches ask which", async () => {
  useStore({
    "generalCourts/303/bills/S22": bill(
      "S22",
      [["2025-11-01", "Reported favorably"]],
      {
        content: {
          Title: "Somerville rent",
          PrimarySponsor: { Name: "Patricia D. Jehlen" }
        }
      }
    ),
    "generalCourts/303/bills/S1447": bill(
      "S1447",
      [["2026-01-15", "Referred to Ways and Means"]],
      {
        content: {
          Title: "Local rent",
          PrimarySponsor: { Name: "Patricia D. Jehlen" }
        }
      }
    ),
    "generalCourts/303/bills/H9": bill("H9", [["2026-02-01", "Hearing"]], {
      content: { Title: "Other", PrimarySponsor: { Name: "Paul Jehlen" } }
    })
  })
  const r = await getSponsoredBills({ name: "Pat Jehlen", court: 303 })
  expect(r.sponsor).toBe("Patricia D. Jehlen")
  expect(r.bills.map(b => b.id)).toEqual(["S1447", "S22"])
  const both = await getSponsoredBills({ name: "Jehlen", court: 303 })
  expect(both.sponsor).toBeNull()
  expect(both.candidates).toEqual(["Patricia D. Jehlen", "Paul Jehlen"])
})

test("district keys match however the ordinal is written", () => {
  expect(districtKey("House", "27th Middlesex")).toBe("house-27-middlesex")
  expect(districtKey("House", "Twenty-Seventh Middlesex")).toBe(
    "house-27-middlesex"
  )
  expect(districtKey("Senate", "Second Middlesex")).toBe("senate-2-middlesex")
  expect(districtKey("Senate", "Suffolk and Middlesex")).toBe(
    "senate-suffolk-middlesex"
  )
})

test("find_legislators: who represents a town, with the wards each district covers", async () => {
  useStore({
    "generalCourts/304/indexes/memberSearch": {
      representatives: [
        {
          Name: "Erika Uyterhoeven",
          MemberCode: "E_U1",
          District: "27th Middlesex",
          Party: "Democrat",
          EmailAddress: "e@x"
        },
        {
          Name: "Christine P. Barber",
          MemberCode: "C_B1",
          District: "34th Middlesex",
          Party: "Democrat",
          EmailAddress: "c@x"
        },
        {
          Name: "Someone Else",
          MemberCode: "S_E1",
          District: "1st Suffolk",
          Party: "Democrat",
          EmailAddress: "s@x"
        }
      ],
      senators: [
        {
          Name: "Patricia D. Jehlen",
          MemberCode: "P_J1",
          District: "Second Middlesex",
          Party: "Democrat",
          EmailAddress: "p@x"
        }
      ]
    },
    "generalCourts/304/districts/house-27-middlesex": {
      municipalities: [
        { name: "Somerville", subdivisions: ["Ward 1", "Ward 2"] }
      ]
    },
    "generalCourts/304/districts/house-34-middlesex": {
      municipalities: [
        { name: "Medford", subdivisions: [] },
        { name: "Somerville", subdivisions: ["Ward 7"] }
      ]
    },
    "generalCourts/304/districts/senate-2-middlesex": {
      municipalities: [{ name: "Somerville", subdivisions: [] }]
    },
    "generalCourts/304/districts/house-1-suffolk": {
      municipalities: [{ name: "Boston", subdivisions: ["Ward 1"] }]
    }
  })
  const found = await findLegislators({ town: "somerville", court: 304 })
  expect(found.map(l => [l.branch, l.name, l.wards])).toEqual([
    ["House", "Christine P. Barber", ["Ward 7"]],
    ["House", "Erika Uyterhoeven", ["Ward 1", "Ward 2"]],
    ["Senate", "Patricia D. Jehlen", []]
  ])
  expect(found[2].mapleUrl).toBe("/legislators/304/P_J1")
  const byName = await findLegislators({ name: "Barber", court: 304 })
  expect(byName.map(l => l.district)).toEqual(["34th Middlesex"])
  expect(await findLegislators({ court: 304 })).toEqual([])
})

test("get_bill_votes: each roll call's tally and the named legislator's vote", async () => {
  useStore({
    "generalCourts/305/indexes/memberSearch": {
      representatives: [],
      senators: [
        {
          Name: "Patricia D. Jehlen",
          MemberCode: "P_J1",
          District: "Second Middlesex",
          Party: "Democrat",
          EmailAddress: "p@x"
        }
      ]
    },
    "votes/senate-305-12": {
      generalCourtNumber: 305,
      bill: "S2561",
      branch: "Senate",
      rollCallNumber: 12,
      questionMotion: "On passage",
      downloadUrl: "https://malegislature.gov/x.pdf"
    },
    "votes/senate-305-12/vote/P_J1": { response: "Yea" },
    "votes/senate-305-12/vote/A_B1": { response: "Yea" },
    "votes/senate-305-12/vote/C_D1": { response: "Nay" },
    "votes/senate-305-13": {
      generalCourtNumber: 305,
      bill: "S1",
      branch: "Senate",
      rollCallNumber: 13
    }
  })
  const votes = await getBillVotes({
    billId: "S2561",
    court: 305,
    legislator: "Jehlen"
  })
  expect(votes).toEqual({
    billId: "S2561",
    court: 305,
    total: 1,
    shown: 1,
    rollCalls: [
      {
        branch: "Senate",
        rollCallNumber: 12,
        motion: "On passage",
        time: null,
        tally: { Yea: 2, Nay: 1 },
        votesOf: [{ name: "Patricia D. Jehlen", response: "Yea" }],
        url: "https://malegislature.gov/x.pdf"
      }
    ]
  })
})

test("latestRollCalls: newest first, taking from each chamber in turn", () => {
  const rc = (branch: string, rollCallNumber: number) => ({
    branch,
    rollCallNumber
  })
  const all = [
    ...[1, 2, 3, 4, 5, 6].map(n => rc("House", n)),
    rc("Senate", 40),
    rc("Senate", 41)
  ]
  expect(latestRollCalls(all, 5)).toEqual([
    rc("House", 6),
    rc("Senate", 41),
    rc("House", 5),
    rc("Senate", 40),
    rc("House", 4)
  ])
  expect(latestRollCalls(all, 20)).toHaveLength(8)
})

// --- Hearings and transcripts --------------------------------------------------
// Invented hearings in court 401: two Housing hearings (one with a finished
// transcript, one still pending), a Transportation one without video, and one
// whose second video has a transcript without speaker labels.

const at = (time: string) => ({ toDate: () => new Date(time) })
const hearing = (
  eventId: number,
  startsAt: string,
  name: string,
  code: string,
  extra: Record<string, any> = {}
) => ({
  type: "hearing",
  startsAt: at(startsAt),
  content: {
    EventId: eventId,
    Name: name,
    Description: `${name} hearing`,
    Status: "Completed",
    HearingHost: { CommitteeCode: code, GeneralCourtNumber: 401 },
    Location: {
      LocationName: "Gardner Auditorium",
      City: "Boston",
      AddressLine1: "24 Beacon St"
    },
    HearingAgendas: [
      {
        Topic: "Rents",
        StartTime: "10:00",
        EndTime: "13:00",
        DocumentsInAgenda: [
          {
            BillNumber: "H100",
            GeneralCourtNumber: 401,
            Title: "An Act relative to rents\r\n"
          },
          { BillNumber: "H200", GeneralCourtNumber: 401, Title: "An Act" }
        ]
      }
    ]
  },
  ...extra
})
const LONG = "word ".repeat(120).trim()
const hearingStore = () =>
  useStore({
    "generalCourts/401/bills/H100": bill("H100", [], {
      hearingIds: ["hearing-5001", "hearing-5003"]
    }),
    "events/hearing-5001": hearing(
      5001,
      "2026-03-10T14:00:00Z",
      "Joint Committee on Housing",
      "J24",
      {
        videos: [
          { title: "Part 1", url: "https://video/1", transcriptionId: "tr1" }
        ]
      }
    ),
    "events/hearing-5002": hearing(
      5002,
      "2026-04-01T14:00:00Z",
      "Joint Committee on Transportation",
      "J30",
      {
        content: {
          ...hearing(0, "", "", "").content,
          EventId: 5002,
          Name: "Joint Committee on Transportation",
          HearingHost: { CommitteeCode: "J30", GeneralCourtNumber: 401 },
          Location: { LocationName: "Room A-2", City: "Boston" },
          HearingAgendas: []
        }
      }
    ),
    "events/hearing-5003": hearing(
      5003,
      "2026-05-01T14:00:00Z",
      "Joint Committee on Housing",
      "J24",
      { videoURL: "https://video/3", videoTranscriptionId: "tr-pending" }
    ),
    "events/hearing-5004": hearing(
      5004,
      "2025-01-15T14:00:00Z",
      "Joint Committee on Housing",
      "J24",
      {
        videos: [
          { title: "Part 1", url: "https://video/4a", transcriptionId: null },
          { title: "Part 2", url: "https://video/4b", transcriptionId: "tr2" }
        ]
      }
    ),
    "events/session-1": {
      type: "session",
      startsAt: at("2026-03-12T14:00:00Z"),
      content: { EventId: 1 }
    },
    "transcriptions/tr1": { id: "tr1" },
    "transcriptions/tr1/paragraphs/p1": {
      start: 0,
      end: 5000,
      text: "Good morning, this hearing will come to order."
    },
    "transcriptions/tr1/paragraphs/p2": {
      start: 65000,
      end: 89500,
      text: "Tenants in my building saw rent increases of thirty percent. Rent stabilization would help tenants stay."
    },
    "transcriptions/tr1/paragraphs/p3": {
      start: 3725000,
      end: 3730000,
      text: "I support H 100 because rent matters."
    },
    "transcriptions/tr1/utterances/u1": {
      speaker: "A",
      start: 0,
      end: 5000,
      text: "Good morning, this hearing will come to order."
    },
    "transcriptions/tr1/utterances/u2": {
      speaker: "B",
      start: 65000,
      end: 89500,
      text: "Tenants in my building saw rent increases of thirty percent."
    },
    "transcriptions/tr1/utterances/u3": {
      speaker: "A",
      start: 3725000,
      end: 3730000,
      text: "I support H 100 because rent matters."
    },
    "transcriptions/tr1/utterances/u4": {
      speaker: "C",
      start: 4000000,
      end: 4100000,
      text: LONG
    },
    "transcriptions/tr2": { id: "tr2" },
    "transcriptions/tr2/paragraphs/p1": {
      start: 1000,
      end: 4000,
      text: "Public comment on housing begins."
    }
  })

test("search_hearings: committee, dates, location and video, newest first", async () => {
  hearingStore()
  const ids = async (args: object) =>
    ((await searchHearings(args)) as any).hearings.map((h: any) => h.id)
  const spring = { from: "2026-03-01", to: "2026-06-30" }
  expect(await ids({ ...spring, committee: "housing" })).toEqual([
    "hearing-5003",
    "hearing-5001"
  ])
  expect(await ids({ ...spring, committee: "J30" })).toEqual(["hearing-5002"])
  expect(await ids({ ...spring, location: "a-2" })).toEqual(["hearing-5002"])
  expect(await ids({ ...spring, hasVideo: false })).toEqual(["hearing-5002"])
  expect(await ids({ ...spring, limit: 1 })).toEqual(["hearing-5003"])

  const r = (await searchHearings({ ...spring, committee: "housing" })) as any
  expect(r.total).toBe(2)
  expect(r.hearings[1]).toMatchObject({
    startsAt: "2026-03-10T14:00:00.000Z",
    upcoming: false,
    committeeCode: "J24",
    location: { name: "Gardner Auditorium", city: "Boston" },
    billIds: ["H100", "H200"],
    hasVideo: true,
    hasTranscript: true,
    mapleUrl: "/hearing/5001",
    url: "https://malegislature.gov/Events/Hearings/Detail/5001"
  })
})

test("search_hearings: a bill's hearings, whatever their dates", async () => {
  hearingStore()
  const r = (await searchHearings({ billId: "H100", court: 401 })) as any
  expect(r.hearings.map((h: any) => h.id)).toEqual([
    "hearing-5003",
    "hearing-5001"
  ])
  expect(
    ((await searchHearings({ billId: "H999", court: 401 })) as any).hearings
  ).toEqual([])
})

test("get_hearing: agenda bills, videos, and whether each transcript is finished", async () => {
  hearingStore()
  const h = (await getHearing({ hearingId: "5001" })) as any
  expect(h.agenda).toEqual([
    {
      topic: "Rents",
      startTime: "10:00",
      endTime: "13:00",
      billCount: 2,
      bills: [
        {
          billId: "H100",
          court: 401,
          title: "An Act relative to rents",
          mapleUrl: "/bills/401/H100"
        },
        {
          billId: "H200",
          court: 401,
          title: "An Act",
          mapleUrl: "/bills/401/H200"
        }
      ]
    }
  ])
  expect(h.location.address).toBe("24 Beacon St")
  expect(h.videos).toEqual([
    {
      video: 1,
      title: "Part 1",
      url: "https://video/1",
      transcriptAvailable: true,
      mapleUrl: "/hearing/5001?v=1"
    }
  ])
  expect(h.hasTranscript).toBe(true)
  // Requested from AssemblyAI but not finished.
  const pending = (await getHearing({ hearingId: "hearing-5003" })) as any
  expect(pending.videos[0].transcriptAvailable).toBe(false)
  expect(pending.hasTranscript).toBe(false)
  expect(await getHearing({ hearingId: "9999" })).toBeNull()
  await expect(getHearing({ hearingId: "hearing-abc" })).rejects.toThrow()
})

test("search_hearing_transcripts: best passage first, timed and linked, no speaker", async () => {
  hearingStore()
  const r = (await searchHearingTranscripts({
    query: "rent stabilization",
    hearingId: "hearing-5001"
  })) as any
  expect(r.searchedHearings.map((h: any) => h.id)).toEqual(["hearing-5001"])
  expect(r.total).toBe(2)
  expect(r.passages[0]).toEqual({
    hearingId: "hearing-5001",
    hearingTitle: "Joint Committee on Housing",
    startsAt: "2026-03-10T14:00:00.000Z",
    video: 1,
    at: "01:05",
    startSeconds: 65,
    endSeconds: 90,
    excerpt:
      "Tenants in my building saw rent increases of thirty percent. Rent stabilization would help tenants stay.",
    mapleUrl: "/hearing/5001?v=1&t=65"
  })
  expect(r.passages[1].at).toBe("01:02:05")
  expect(JSON.stringify(r)).not.toMatch(/speaker/i)

  // A bill's hearings: the pending transcript is skipped, not an error.
  process.env.CURRENT_COURT = "401"
  const byBill = (await searchHearingTranscripts({
    query: "H.100",
    billId: "H100"
  })) as any
  delete process.env.CURRENT_COURT
  expect(byBill.searchedHearings.map((h: any) => h.id)).toEqual([
    "hearing-5003",
    "hearing-5001"
  ])
  expect(byBill.passages.map((p: any) => p.startSeconds)).toEqual([3725])

  // A topic alone: the hearings of the bills a search by meaning finds.
  process.env.CURRENT_COURT = "401"
  const byTopic = (await searchHearingTranscripts({ query: "rent" })) as any
  delete process.env.CURRENT_COURT
  expect(byTopic.searchedHearings.map((h: any) => h.id)).toEqual([
    "hearing-5003",
    "hearing-5001"
  ])
  expect(byTopic.total).toBe(2)
})

test("get_hearing_transcript: a time range, speaker letters only, continued past maxChars", async () => {
  hearingStore()
  const t = (await getHearingTranscript({
    hearingId: "hearing-5001",
    fromSeconds: 60,
    maxChars: 500
  })) as any
  expect(t.segments).toEqual([
    {
      at: "01:05",
      startSeconds: 65,
      endSeconds: 90,
      speaker: "Speaker B",
      text: "Tenants in my building saw rent increases of thirty percent."
    },
    {
      at: "01:02:05",
      startSeconds: 3725,
      endSeconds: 3730,
      speaker: "Speaker A",
      text: "I support H 100 because rent matters."
    }
  ])
  expect(t.truncated).toBe(true)
  expect(t.nextFromSeconds).toBe(4000)
  expect(t.mapleUrl).toBe("/hearing/5001?v=1&t=60")
  expect(t.speakerNote).toMatch(/not an identified person/)

  const range = (await getHearingTranscript({
    hearingId: "5001",
    toSeconds: 60
  })) as any
  expect(range.segments.map((s: any) => s.startSeconds)).toEqual([0])
  expect(range.truncated).toBe(false)

  // The first video has no transcript; the second has paragraphs, no speakers.
  const second = (await getHearingTranscript({ hearingId: "5004" })) as any
  expect(second.video).toBe(2)
  expect(second.segments).toEqual([
    {
      at: "00:01",
      startSeconds: 1,
      endSeconds: 4,
      speaker: null,
      text: "Public comment on housing begins."
    }
  ])
  expect(second.speakerNote).toBeNull()

  const pending = (await getHearingTranscript({ hearingId: "5003" })) as any
  expect(pending.transcriptAvailable).toBe(false)
  expect(await getHearingTranscript({ hearingId: "9999" })).toBeNull()
})

test("transcript search terms, times and excerpts", () => {
  expect(searchTerms("What did tenants say about H.4746?")).toEqual([
    "4746",
    "tenant",
    "say"
  ])
  expect(clockTime(65000)).toBe("01:05")
  expect(clockTime(3725000)).toBe("01:02:05")
  const text = "a ".repeat(300) + "stabilization " + "b ".repeat(300)
  const excerpt = excerptAround(text, ["stabilization"], 100)
  expect(excerpt).toContain("stabilization")
  expect(excerpt.startsWith("…") && excerpt.endsWith("…")).toBe(true)
  expect(excerptAround("short", ["x"])).toBe("short")
})

test("search_hearing_transcripts by meaning: the court's segments, or a hearing's, nearest first", async () => {
  hearingStore()
  const segment = (
    tid: string,
    id: string,
    s: Record<string, any>
  ): [string, any] => [
    `transcriptions/${tid}/transcriptSegments/${id}`,
    {
      transcriptionId: tid,
      hearingId: "hearing-5001",
      eventId: 5001,
      court: 401,
      hearingTitle: "Joint Committee on Housing",
      startsAt: at("2026-03-10T14:00:00Z"),
      video: 1,
      ...s
    }
  ]
  for (const [k, v] of [
    segment("tr1", "00000", {
      start: 0,
      end: 55000,
      text: "Good morning.",
      distance: 0.6
    }),
    segment("tr1", "00001", {
      start: 60000,
      end: 120000,
      text: "Landlords raised what we pay by a third this year.",
      distance: 0.2
    }),
    segment("trX", "00000", {
      hearingId: "hearing-5003",
      eventId: 5003,
      video: 2,
      start: 5000,
      end: 9000,
      text: "Families are being priced out.",
      distance: 0.3
    }),
    segment("trOld", "00000", {
      court: 400,
      hearingId: "hearing-1",
      start: 0,
      end: 1000,
      text: "Last session.",
      distance: 0.1
    })
  ])
    store.set(k, v)

  process.env.CURRENT_COURT = "401"
  const all = (await searchHearingTranscripts({
    query: "rent going up",
    limit: 2
  })) as any
  expect(all).toMatchObject({
    method: "meaning",
    court: 401,
    searchedHearings: null
  })
  expect(all.passages).toEqual([
    {
      relevanceScore: 0.8,
      hearingId: "hearing-5001",
      hearingTitle: "Joint Committee on Housing",
      startsAt: "2026-03-10T14:00:00.000Z",
      video: 1,
      at: "01:00",
      startSeconds: 60,
      endSeconds: 120,
      excerpt: "Landlords raised what we pay by a third this year.",
      mapleUrl: "/hearing/5001?v=1&t=60"
    },
    expect.objectContaining({
      hearingId: "hearing-5003",
      mapleUrl: "/hearing/5003?v=2&t=5"
    })
  ])

  const one = (await searchHearingTranscripts({
    query: "rent going up",
    hearingId: "5001"
  })) as any
  expect(one.searchedHearings.map((h: any) => h.id)).toEqual(["hearing-5001"])
  expect(one.passages.map((p: any) => p.startSeconds)).toEqual([60, 0])

  // A bill number is matched by its words: meaning can blur it.
  const byNumber = (await searchHearingTranscripts({
    query: "H.100",
    hearingId: "5001"
  })) as any
  expect(byNumber.method).toBe("words")
  expect(byNumber.passages.map((p: any) => p.startSeconds)).toEqual([3725])
  delete process.env.CURRENT_COURT
})

test("search_hearing_transcripts falls back to words when no segment matches", async () => {
  hearingStore()
  process.env.CURRENT_COURT = "401"
  const r = (await searchHearingTranscripts({
    query: "rent stabilization",
    hearingId: "5001"
  })) as any
  delete process.env.CURRENT_COURT
  expect(r.method).toBe("words")
  expect(r.passages[0].startSeconds).toBe(65)
})
