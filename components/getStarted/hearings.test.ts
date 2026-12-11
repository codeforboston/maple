import {
  fetchHearingData,
  fetchTranscriptionData
} from "components/hearing/hearing"
import {
  billIdsOf,
  bySize,
  clockTime,
  countMentions,
  countUpcomingHearings,
  excerptAt,
  findMentions,
  getHearing,
  hasTranscript,
  hearingHref,
  hearingLabel,
  listBills,
  listIssueHearings,
  loadTranscripts,
  mentionPattern,
  spreadOut,
  TourHearing
} from "./hearings"

// The search server and the hearing page's loaders are not reached here.
const mockPerform = jest.fn()
jest.mock("typesense", () => ({
  SearchClient: jest.fn().mockImplementation(() => ({
    multiSearch: { perform: (...args: unknown[]) => mockPerform(...args) }
  }))
}))
jest.mock("components/search/common", () => ({
  getServerConfig: () => ({ apiKey: "key", nodes: [] })
}))
jest.mock("components/hearing/hearing", () => ({
  fetchHearingData: jest.fn(),
  fetchTranscriptionData: jest.fn()
}))

/** The searches the server was last asked. */
const asked = () => mockPerform.mock.calls.at(-1)[0].searches

/** A hearing as the search stores it. */
const record = (over: object = {}) => ({
  id: "hearing-5367",
  eventId: 5367,
  startsAt: Date.UTC(2025, 8, 17, 15),
  committeeCode: "J28",
  committeeName: "Joint Committee on Tests",
  description: "A notice",
  agendaTopics: ["Zoning & Chapter 40B"],
  billNumbers: ["H1", "H2"],
  court: 194,
  hasVideo: true,
  ...over
})
const found = (documents: object[], facets?: object[]) => ({
  found: documents.length,
  hits: documents.map(document => ({ document })),
  facet_counts: facets
})

const paragraph = (start: number, text: string) => ({
  start,
  end: start + 1000,
  confidence: 1,
  text
})

beforeEach(() => mockPerform.mockReset())

describe("hearingLabel", () => {
  it("is the committee's own topic, tidied", () => {
    expect(hearingLabel(["Zoning & Chapter 40B"])).toBe("Zoning & Chapter 40B")
    expect(hearingLabel(["Topic: Property"])).toBe("Property")
    expect(hearingLabel(["licensing,  driver's education, and other."])).toBe(
      "Licensing, driver's education, and other"
    )
  })

  it("says a repeated topic once and joins different ones", () => {
    expect(hearingLabel(["Immigration", "immigration "])).toBe("Immigration")
    expect(hearingLabel(["Banking", "Insurance"])).toBe("Banking / Insurance")
  })

  it("falls back on a short description, and on nothing for a notice", () => {
    expect(hearingLabel([], "<p>Informational Hearing</p>")).toBe(
      "Informational Hearing"
    )
    expect(hearingLabel([""], "word ".repeat(40))).toBe("")
    expect(hearingLabel([])).toBe("")
  })
})

describe("mentionPattern", () => {
  const names = (bill: string, text: string) => mentionPattern(bill)!.test(text)

  it("finds a bill's number the ways it is said and transcribed", () => {
    for (const said of [
      "in favor of House Bill 94 and",
      "support of H.94.",
      "when it comes to H94 and H97",
      "on H 94, which",
      "HB 94 would",
      "House 94 is",
      "House Bill No. 94",
      "house bill number 94"
    ])
      expect(names("H94", said)).toBe(true)
    expect(names("S35", "support H.77 and S35, the Fair Act")).toBe(true)
    expect(names("S51", "about Senate Bill 51.")).toBe(true)
    expect(names("S51", "Advance Senate Bill S51. It is")).toBe(true)
    expect(names("H1234", "House Bill 1,234 would")).toBe(true)
  })

  it("does not take other numbers and words for the bill", () => {
    // A longer number, a different one, and a visa.
    expect(names("S35", "S 350 is another bill")).toBe(false)
    expect(names("H94", "H 9 and 4 others")).toBe(false)
    expect(names("H1", "an H1B visa")).toBe(false)
    // Words that end in the letter, and a possessive.
    expect(names("S35", "it's 35 degrees")).toBe(false)
    expect(names("S35", "the bills 35 years ago")).toBe(false)
    expect(names("H94", "with 94 members")).toBe(false)
    // A count of votes.
    expect(names("S37", "it passed the Senate 37 to 2")).toBe(false)
    expect(names("S37", "the Senate 37-2")).toBe(false)
    // The other chamber's bill of the same number.
    expect(names("H94", "Senate Bill 94")).toBe(false)
  })

  it("has no pattern for a docket or anything else", () => {
    expect(mentionPattern("HD4521")).toBeNull()
    expect(mentionPattern("")).toBeNull()
  })
})

describe("excerptAt", () => {
  it("quotes from the sentence that names the bill", () => {
    expect(excerptAt("I support  H.94.\nThank you.", 11)).toBe(
      "I support H.94. Thank you."
    )
    // What a speaker says of themselves first stays out.
    const text = "I live at 12 Example St.  Apt 3. I support H.94 today."
    expect(excerptAt(text, text.indexOf("H.94"))).toBe(
      "… I support H.94 today."
    )
  })

  it("starts a long one at the sentence in question and cuts at a word", () => {
    const before = "Thank you for having me. ".repeat(20)
    const text = `${before}I am here to support H.94 today. ${"More words follow here. ".repeat(
      30
    )}`
    const excerpt = excerptAt(text, text.indexOf("H.94"))
    expect(excerpt).toMatch(/^… I am here to support H\.94 today\./)
    expect(excerpt).toMatch(/…$/)
    expect(excerpt.length).toBeLessThan(320)
  })
})

describe("mentions", () => {
  const transcripts = [
    {
      video: 0,
      paragraphs: [
        paragraph(10_000, "Welcome to the hearing."),
        paragraph(60_000, "I support H.94 because it helps."),
        paragraph(70_000, "As I said, House Bill 94 matters."),
        paragraph(400_000, "We oppose H94 and S35."),
        paragraph(900_000, "Finally, on H 94.")
      ]
    },
    { video: 1, paragraphs: [paragraph(5_000, "Back on H.94 after lunch.")] }
  ]

  it("finds every paragraph that names the bill, in order", () => {
    expect(
      findMentions(transcripts, "H94").map(m => [m.video, m.start])
    ).toEqual([
      [0, 60_000],
      [0, 70_000],
      [0, 400_000],
      [0, 900_000],
      [1, 5_000]
    ])
    expect(findMentions(transcripts, "S35")[0].excerpt).toBe(
      "We oppose H94 and S35."
    )
    expect(findMentions(transcripts, "HD9")).toEqual([])
  })

  it("quotes moments a while apart, or in another video, one of each stretch", () => {
    const chosen = spreadOut(findMentions(transcripts, "H94"), 3)
    // 60s and 70s are one stretch; the one that takes a side stands for it.
    expect(chosen.map(m => [m.video, m.start])).toEqual([
      [0, 60_000],
      [0, 400_000],
      [0, 900_000]
    ])
    expect(spreadOut(findMentions(transcripts, "H94"), 9)).toHaveLength(4)
  })

  it("quotes people taking a side before the bill named in passing", () => {
    const heard = [
      {
        video: 0,
        paragraphs: [
          paragraph(10_000, "Next on the agenda, H.94, filed by Rep. Example."),
          paragraph(500_000, "H.94 would change the rules."),
          paragraph(900_000, "We oppose H.94 as written."),
          paragraph(1_500_000, "I urge you to pass H.94.")
        ]
      }
    ]
    const mentions = findMentions(heard, "H94")
    // Both sides' speakers, then the first named in passing, in time order.
    expect(spreadOut(mentions, 3).map(m => m.start)).toEqual([
      10_000, 900_000, 1_500_000
    ])
    expect(spreadOut(mentions, 2).map(m => m.start)).toEqual([
      900_000, 1_500_000
    ])
  })

  it("counts how often each bill was named", () => {
    expect(countMentions(transcripts, ["H94", "S35", "H1"])).toEqual({
      H94: 5,
      S35: 1,
      H1: 0
    })
  })

  it("knows a hearing with no transcript", () => {
    expect(hasTranscript(transcripts)).toBe(true)
    expect(hasTranscript([{ video: 0, paragraphs: [] }])).toBe(false)
    expect(hasTranscript([])).toBe(false)
  })
})

describe("links and times", () => {
  it("opens a hearing's page at a moment in its first video", () => {
    expect(hearingHref(5349)).toBe("/hearing/5349")
    expect(hearingHref(5349, { video: 0, start: 1_131_900, excerpt: "" })).toBe(
      "/hearing/5349?t=1131"
    )
    // A later video has no address of its own.
    expect(hearingHref(5349, { video: 1, start: 5_000, excerpt: "" })).toBe(
      "/hearing/5349"
    )
  })

  it("reads a moment as a clock does", () => {
    expect(clockTime(1_131_000)).toBe("18:51")
    expect(clockTime(6_873_000)).toBe("1:54:33")
    expect(clockTime(9_000)).toBe("0:09")
  })
})

describe("lists of hearings", () => {
  const hearing = (id: number, billIds: string[], startsAt = id) =>
    ({ id, billIds, startsAt } as TourHearing)

  it("puts the hearings with the most bills first, the earlier among equals", () => {
    expect(
      bySize([
        hearing(3, ["H1"]),
        hearing(2, ["H1", "H2"]),
        hearing(1, ["H3", "H4"])
      ]).map(h => h.id)
    ).toEqual([1, 2, 3])
  })

  it("counts a bill heard twice once", () => {
    expect(
      billIdsOf([hearing(1, ["H1", "H2"]), hearing(2, ["H2", "H3"])])
    ).toEqual(["H1", "H2", "H3"])
  })
})

describe("the search", () => {
  const issue = {
    key: "housing",
    topic: "housing" as const,
    committees: ["J28", "J29"],
    also: [5366]
  }

  it("asks for an issue's committees' hearings and the others it lists", async () => {
    mockPerform.mockResolvedValue({
      results: [
        found([
          record(),
          record({
            id: "hearing-5366",
            eventId: 5366,
            committeeCode: "J26",
            agendaTopics: ["Housing"]
          }),
          // An informational hearing, with no bills.
          record({ id: "hearing-5179", eventId: 5179, billNumbers: [] })
        ])
      ]
    })
    const { own, also } = await listIssueHearings(issue, 194)
    expect(asked()).toEqual([
      expect.objectContaining({
        collection: "hearings",
        filter_by:
          "court:=194 && (committeeCode:=[J28,J29] || id:=[hearing-5366])"
      })
    ])
    expect(own).toEqual([
      {
        id: 5367,
        court: 194,
        startsAt: Date.UTC(2025, 8, 17, 15),
        committee: "Joint Committee on Tests",
        committeeCode: "J28",
        label: "Zoning & Chapter 40B",
        billIds: ["H1", "H2"],
        hasVideo: true
      }
    ])
    expect(also.map(h => [h.id, h.label])).toEqual([[5366, "Housing"]])
  })

  it("asks for the committees alone where the issue lists no others", async () => {
    mockPerform.mockResolvedValue({ results: [found([])] })
    await listIssueHearings({ ...issue, also: undefined }, 194)
    expect(asked()[0].filter_by).toBe(
      "court:=194 && (committeeCode:=[J28,J29])"
    )
  })

  it("finds one hearing by its number, or none", async () => {
    mockPerform.mockResolvedValue({ results: [found([record()])] })
    expect((await getHearing(5367))?.id).toBe(5367)
    expect(asked()[0].filter_by).toBe("id:=hearing-5367")
    mockPerform.mockResolvedValue({ results: [found([])] })
    expect(await getHearing(1)).toBeNull()
  })

  it("lists bills by their numbers, with the topics most are filed under", async () => {
    mockPerform.mockResolvedValue({
      results: [
        found(
          [{ number: "H1", title: "One", testimonyCount: 0 }],
          [
            {
              field_name: "topics.lvl1",
              counts: [
                {
                  value:
                    "Housing and Community Development > Landlord and tenant",
                  count: 9
                },
                { value: "Taxation > Property tax", count: 4 }
              ]
            }
          ]
        )
      ]
    })
    const { bills, about } = await listBills(194, ["H1", "S2"])
    expect(asked()).toEqual([
      expect.objectContaining({
        collection: "bills",
        filter_by: "court:=194 && number:=[H1,S2]",
        facet_by: "topics.lvl1"
      })
    ])
    expect(bills.map(b => b.number)).toEqual(["H1"])
    expect(about).toEqual(["Landlord and tenant", "Property tax"])
  })

  it("asks in pages for more bills than one answer holds, and not at all for none", async () => {
    const ids = Array.from({ length: 300 }, (_, i) => `H${i + 1}`)
    mockPerform.mockResolvedValue({
      results: [
        found([{ number: "H1", title: "One", testimonyCount: 0 }]),
        found([{ number: "H300", title: "Last", testimonyCount: 0 }])
      ]
    })
    const { bills } = await listBills(194, ids)
    expect(asked().map((s: { page: number }) => s.page)).toEqual([1, 2])
    expect(asked()[1].facet_by).toBeUndefined()
    expect(bills.map(b => b.number)).toEqual(["H1", "H300"])
    mockPerform.mockClear()
    expect(await listBills(194, [])).toEqual({ bills: [], about: [] })
    expect(mockPerform).not.toHaveBeenCalled()
  })

  it("counts the bills with a hearing to come, among a topic's if given", async () => {
    mockPerform.mockResolvedValue({ results: [{ found: 11 }] })
    expect(await countUpcomingHearings(194)).toBe(11)
    expect(asked()[0].filter_by).toMatch(/^court:=194 && nextHearingAt:>=\d+$/)
    await countUpcomingHearings(194, ["A > b (c, d)", "E > f"])
    expect(asked()[0].filter_by).toMatch(
      /&& topics\.lvl1:=\[`A > b \(c, d\)`,`E > f`\]$/
    )
  })

  it("fails whole when the server refuses a search", async () => {
    mockPerform.mockResolvedValue({ results: [{ error: "bad filter" }] })
    await expect(getHearing(5367)).rejects.toThrow("bad filter")
  })
})

describe("loadTranscripts", () => {
  it("reads each video's transcript through the hearing page's loaders", async () => {
    jest.mocked(fetchHearingData).mockResolvedValue({
      videos: [
        { title: "one", url: "a.mp4", transcriptionId: "t1" },
        { title: "two", url: "b.mp4", transcriptionId: null }
      ]
    } as any)
    jest
      .mocked(fetchTranscriptionData)
      .mockResolvedValue([paragraph(0, "Hello.")])
    expect(await loadTranscripts(5349)).toEqual([
      { video: 0, paragraphs: [paragraph(0, "Hello.")] },
      { video: 1, paragraphs: [] }
    ])
    expect(fetchHearingData).toHaveBeenCalledWith("5349")
    expect(fetchTranscriptionData).toHaveBeenCalledTimes(1)
  })

  it("has none for a hearing MAPLE does not have", async () => {
    jest.mocked(fetchHearingData).mockResolvedValue(null)
    expect(await loadTranscripts(1)).toEqual([])
  })
})
