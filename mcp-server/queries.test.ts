const collection = jest.fn()
jest.mock("firebase-admin", () => ({ firestore: () => ({ collection }) }))
jest.mock("@google-cloud/aiplatform", () => ({
  PredictionServiceClient: class {
    predict = async () => [{ predictions: [{ embeddings: { values: [1] } }] }]
  },
  helpers: { toValue: (v: unknown) => v, fromValue: (v: unknown) => v }
}))

import { billIdsIn, listSponsors, searchBills } from "./queries"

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
