const collection = jest.fn()
const doc = jest.fn()
jest.mock("firebase-admin", () => ({ firestore: () => ({ collection, doc }) }))
jest.mock("@google-cloud/aiplatform", () => ({
  PredictionServiceClient: class {
    predict = async () => [{ predictions: [{ embeddings: { values: [1] } }] }]
  },
  helpers: { toValue: (v: unknown) => v, fromValue: (v: unknown) => v }
}))

import {
  billIdsIn,
  districtKey,
  findLegislators,
  getBillStatus,
  getBillVotes,
  getSponsoredBills,
  latestRollCalls,
  listBillsByTestimony,
  listSponsors,
  nameMatches,
  replacementIn,
  searchBills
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
const coll = (path: string): any => {
  const query = (filters: [string, string, any][], max?: number): any => ({
    where: (f: string, op: string, v: any) =>
      query([...filters, [f, op, v]], max),
    // Unsorted: callers' own order is what the tests check.
    orderBy: () => query(filters, max),
    limit: (n: number) => query(filters, n),
    select: () => query(filters, max),
    get: async () => {
      const docs = [...store.keys()]
        .filter(
          k =>
            k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/")
        )
        .map(snap)
        .filter(d =>
          filters.every(([f, op, v]) =>
            op === "in"
              ? v.includes(d.get(f))
              : op === ">"
              ? d.get(f) > v
              : d.get(f) === v
          )
        )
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

test("list_bills_by_testimony: most testimony first, bills without any left out, filters and total exact", async () => {
  const housing = { id: "J24", name: "Joint Committee on Housing" }
  const counts = (testimonyCount: number, extra = {}) => ({
    testimonyCount,
    endorseCount: testimonyCount,
    ...extra
  })
  useStore({
    "generalCourts/304/bills/H10": bill("H10", [], counts(2)),
    "generalCourts/304/bills/H9": bill("H9", [], counts(2)),
    "generalCourts/304/bills/S1": bill(
      "S1",
      [],
      counts(1, { currentCommittee: housing })
    ),
    "generalCourts/304/bills/S2": bill("S2", [], counts(0)),
    "generalCourts/304/bills/H700": bill(
      "H700",
      [["2026-01-15", "Hearing scheduled"]],
      {
        testimonyCount: 12,
        endorseCount: 7,
        opposeCount: 4,
        neutralCount: 1,
        currentCommittee: housing
      }
    )
  })
  const all = await listBillsByTestimony({ court: 304 })
  expect(all.bills.map(b => [b.id, b.testimonyCount])).toEqual([
    ["H700", 12],
    ["H9", 2],
    ["H10", 2],
    ["S1", 1]
  ])
  expect(all.bills[0]).toMatchObject({
    court: 304,
    testimonyCounts: { support: 7, oppose: 4, neutral: 1 },
    latestAction: { action: "Hearing scheduled" }
  })

  expect(all.note).toMatch(/written testimony.*leave out spoken testimony/)

  const top = await listBillsByTestimony({ court: 304, limit: 1 })
  expect([top.total, top.bills.map(b => b.id)]).toEqual([4, ["H700"]])

  const inHousing = await listBillsByTestimony({
    court: 304,
    committee: housing.name
  })
  expect(inHousing.total).toBe(2)
  expect(inHousing.bills.map(b => b.id)).toEqual(["H700", "S1"])

  await expect(
    listBillsByTestimony({ court: 304, limit: 51 })
  ).rejects.toThrow()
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
