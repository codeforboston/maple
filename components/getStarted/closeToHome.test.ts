import { getMember } from "components/db/members"
import {
  byTownOrder,
  listTownBills,
  loadSeatBills,
  matchTown,
  namesTown,
  rankSeatBills,
  SeatBills,
  townKey,
  townName,
  yoursOn
} from "./closeToHome"
import { BillRecord, query } from "./hearings"

// The search server and the database are stand-ins; the rest is used as it
// is.
jest.mock("./hearings", () => ({
  ...jest.requireActual("./hearings"),
  query: jest.fn()
}))
jest.mock("components/hearing/hearing", () => ({}))
jest.mock("components/db/members", () => ({ getMember: jest.fn() }))

const bill = (
  number: string,
  title = `Bill ${number}`,
  more: Partial<BillRecord> = {}
): BillRecord => ({ number, title, testimonyCount: 0, ...more })

const hits = <T>(documents: T[]) => ({
  found: documents.length,
  hits: documents.map(document => ({ document }))
})

describe("towns", () => {
  it("matches MassGIS's spelling of a town to the Legislature's", () => {
    const spellings = ["Manchester-by-the-sea", "North Attleborough", "Newton"]
    expect(matchTown(spellings, "MANCHESTER-BY-THE-SEA")).toBe(
      "Manchester-by-the-sea"
    )
    expect(matchTown(spellings, "NORTH ATTLEBOROUGH")).toBe(
      "North Attleborough"
    )
    expect(matchTown(spellings, "NEWTON")).toBe("Newton")
    // A town with no bills listed under it.
    expect(matchTown(spellings, "NEWBURY")).toBeNull()
    expect(townKey("Manchester-by-the-Sea")).toBe(
      townKey("MANCHESTER BY THE SEA")
    )
  })

  it("writes a town's name as people do", () => {
    expect(townName("NORTH ATTLEBOROUGH")).toBe("North Attleborough")
    expect(townName("MANCHESTER-BY-THE-SEA")).toBe("Manchester-by-the-Sea")
    expect(townName("BOSTON")).toBe("Boston")
  })

  it("finds a title that names the town as a city or town", () => {
    const newton = "NEWTON"
    expect(
      namesTown(
        "An Act authorizing the city of Newton to issue pension obligation bonds or notes",
        newton
      )
    ).toBe(true)
    expect(
      namesTown(
        "An Act relative to the town of Manchester-by-the-Sea",
        "MANCHESTER-BY-THE-SEA"
      )
    ).toBe(true)
    expect(
      namesTown(
        "An Act relative to the town of Manchester by the Sea",
        "MANCHESTER-BY-THE-SEA"
      )
    ).toBe(true)
    // Not a town whose name starts the same way, nor a town named in passing.
    expect(
      namesTown("An Act relative to the city of Newburyport", "NEWBURY")
    ).toBe(false)
    expect(namesTown("An Act relative to the city of Newton", "NEWTON")).toBe(
      true
    )
    expect(namesTown("By Representative Sangiolo of Newton", newton)).toBe(
      false
    )
  })

  it("lists a town's bills with a hearing coming first, then the most talked about, then the newest", () => {
    const now = Date.UTC(2026, 11, 11)
    const bills = [
      bill("H10"),
      bill("H200"),
      bill("S5", "", { testimonyCount: 2 }),
      bill("H9", "", { nextHearingAt: now + 1000 }),
      bill("H300", "", { nextHearingAt: now - 1000 })
    ]
    expect(bills.sort(byTownOrder(now)).map(b => b.number)).toEqual([
      "H9",
      "S5",
      "H300",
      "H200",
      "H10"
    ])
  })
})

describe("listTownBills", () => {
  beforeEach(() => jest.mocked(query).mockReset())

  it("takes the Legislature's list and the titles that name the town, once each", async () => {
    jest
      .mocked(query)
      .mockResolvedValueOnce([
        {
          found: 9000,
          facet_counts: [
            {
              field_name: "city",
              counts: [
                { value: "Boston", count: 50 },
                { value: "Newton", count: 9 }
              ]
            }
          ]
        }
      ])
      .mockResolvedValueOnce([
        // Titles with the town's name in them.
        hits([
          bill("S3249", "An Act authorizing the city of Newton to issue bonds"),
          bill("S552", "An Act authorizing the city of Newton to prohibit"),
          bill("H1317", "An Act improving access to breast pumps of Newton")
        ]),
        // The Legislature's list.
        hits([
          bill("S552", "An Act authorizing the city of Newton to prohibit"),
          bill("H2335", "An Act extending residency requirements")
        ])
      ])
    const bills = await listTownBills(194, "NEWTON", 0)
    expect(bills.map(b => b.number).sort()).toEqual(["H2335", "S3249", "S552"])
    const [, [byTitle, listed]] = jest
      .mocked(query)
      .mock.calls.map(([searches]) => searches as any[])
    expect(byTitle).toMatchObject({
      q: "Newton",
      query_by: "title",
      filter_by: "court:=194"
    })
    expect(listed).toMatchObject({
      filter_by: "court:=194 && city:=`Newton`"
    })
  })

  it("goes by the titles alone for a town with no bills listed under it", async () => {
    jest
      .mocked(query)
      .mockResolvedValueOnce([{ found: 0, facet_counts: [] }])
      .mockResolvedValueOnce([
        hits([bill("H5", "An Act relative to the town of Newbury")])
      ])
    expect((await listTownBills(194, "NEWBURY", 0)).map(b => b.number)).toEqual(
      ["H5"]
    )
    expect(jest.mocked(query).mock.calls[1][0]).toHaveLength(1)
  })
})

describe("the person's legislators", () => {
  const seatBills: SeatBills = {
    representative: {
      name: "Rep Example",
      sponsored: new Set(["H1"]),
      cosponsored: new Set(["H2", "S3", "H1"])
    },
    senator: {
      name: "Sen Example",
      sponsored: new Set(["S3"]),
      cosponsored: new Set(["H2"])
    }
  }

  it("says where a bill has them, lead sponsor first", () => {
    expect(yoursOn(seatBills, "H1")).toEqual([
      { role: "representative", name: "Rep Example", how: "sponsor" }
    ])
    expect(yoursOn(seatBills, "S3")).toEqual([
      { role: "senator", name: "Sen Example", how: "sponsor" },
      { role: "representative", name: "Rep Example", how: "cosponsor" }
    ])
    expect(yoursOn(seatBills, "H99")).toEqual([])
    expect(yoursOn(null, "H1")).toEqual([])
  })

  it("reads each legislator's lists from their record", async () => {
    jest
      .mocked(getMember)
      .mockImplementation(async (_court, id) =>
        id === "REP1"
          ? ({ SponsoredBills: ["H1"], CoSponsoredBills: ["H2"] } as any)
          : undefined
      )
    const loaded = await loadSeatBills(194, {
      representative: { id: "REP1", district: "1st Test", name: "Rep Example" },
      senator: null
    })
    expect(loaded.representative?.sponsored).toEqual(new Set(["H1"]))
    expect(loaded.representative?.cosponsored).toEqual(new Set(["H2"]))
    expect(loaded.senator).toBeNull()
  })

  it("ranks their bills on a topic: those they filed first, then the most co-sponsored", async () => {
    jest
      .mocked(query)
      .mockReset()
      .mockResolvedValueOnce([
        hits([
          { number: "H2", cosponsorCount: 40 },
          { number: "H1", cosponsorCount: 2 },
          { number: "S3", cosponsorCount: 5 }
        ])
      ])
    expect(await rankSeatBills(194, seatBills, ["Housing > Rent"])).toEqual([
      "S3",
      "H1",
      "H2"
    ])
    const [search] = jest.mocked(query).mock.calls[0][0] as any[]
    expect(search.filter_by).toBe(
      "court:=194 && number:=[H1,H2,S3] && topics.lvl1:=[`Housing > Rent`]"
    )
  })

  it("ranks only the bills it is given, such as those heard on an issue, whatever their topic", async () => {
    jest
      .mocked(query)
      .mockReset()
      .mockResolvedValueOnce([hits([{ number: "H2", cosponsorCount: 40 }])])
    expect(
      await rankSeatBills(
        194,
        seatBills,
        ["Housing > Rent"],
        new Set(["H2", "H7"])
      )
    ).toEqual(["H2"])
    const [search] = jest.mocked(query).mock.calls[0][0] as any[]
    expect(search.filter_by).toBe("court:=194 && number:=[H2]")
  })

  it("asks nothing when none of the bills given are theirs", async () => {
    jest.mocked(query).mockReset()
    expect(await rankSeatBills(194, seatBills, [], new Set(["H7"]))).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })

  it("asks for a long list a page of ids at a time", async () => {
    const many: SeatBills = {
      representative: {
        name: "Rep Example",
        sponsored: new Set(),
        cosponsored: new Set(Array.from({ length: 600 }, (_, i) => `H${i}`))
      },
      senator: null
    }
    jest
      .mocked(query)
      .mockReset()
      .mockResolvedValueOnce([hits([]), hits([]), hits([])])
    expect(await rankSeatBills(194, many)).toEqual([])
    expect(jest.mocked(query).mock.calls[0][0]).toHaveLength(3)
  })

  it("asks for nothing when they have no bills", async () => {
    jest.mocked(query).mockReset()
    expect(
      await rankSeatBills(194, { representative: null, senator: null })
    ).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })
})
