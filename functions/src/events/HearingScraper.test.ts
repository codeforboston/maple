const bills: Record<string, any> = {
  "generalCourts/194/bills/S3141": {
    content: {
      Title: "An Act relative to the Senate version",
      PrimarySponsor: { Id: "SEN1", Name: "Senate Sponsor" }
    }
  },
  "generalCourts/194/bills/H5630": {
    content: {
      Title: "An Act relative to the House version",
      PrimarySponsor: null
    }
  }
}

jest.mock("../firebase", () => ({
  db: {
    doc: (path: string) => ({
      get: async () => ({
        id: path.split("/").pop(),
        exists: path in bills,
        data: () => bills[path]
      })
    }),
    collection: () => ({
      doc: () => ({ get: async () => ({ exists: false }) })
    })
  },
  storage: {},
  Timestamp: {
    now: () => ({}),
    fromMillis: (millis: number) => ({ toMillis: () => millis })
  }
}))

jest.mock("../malegislature", () => ({
  getHearing: jest.fn(),
  timeZone: "America/New_York"
}))

import * as api from "../malegislature"
import { HearingScraper } from "./HearingScraper"

const getHearing = api.getHearing as jest.Mock

const hearing = (overrides: Record<string, unknown>) => ({
  EventId: 5781,
  EventDate: "2026-07-31T11:00:00",
  StartTime: "2026-07-31T11:00:00",
  Name: "Conference Committee",
  Status: "Completed",
  Description:
    "Conference Committee of the House and Senate to Resolve Differences Between S.3141 and H.5630",
  HearingHost: { CommitteeCode: null, GeneralCourtNumber: 194 },
  Location: {
    AddressLine1: "24 Beacon Street",
    AddressLine2: null,
    City: "Boston",
    LocationName: "222",
    State: "MA",
    ZipCode: "02133"
  },
  HearingAgendas: [],
  RescheduledHearing: null,
  ...overrides
})

describe("HearingScraper.getEvent", () => {
  it("adds the bills named in a conference hearing's description to its agenda", async () => {
    getHearing.mockResolvedValue(hearing({}))

    const event = await new HearingScraper().getEvent({ EventId: 5781 })

    expect(event.content.HearingAgendas).toEqual([
      {
        DocumentsInAgenda: [
          {
            BillNumber: "S3141",
            GeneralCourtNumber: 194,
            PrimarySponsor: { Id: "SEN1" },
            Title: "An Act relative to the Senate version"
          },
          {
            BillNumber: "H5630",
            GeneralCourtNumber: 194,
            PrimarySponsor: null,
            Title: "An Act relative to the House version"
          }
        ],
        StartTime: "2026-07-31T11:00:00",
        EndTime: "2026-07-31T11:00:00",
        Topic: "Conference Committee"
      }
    ])
  })

  it("leaves out bills we don't have", async () => {
    getHearing.mockResolvedValue(
      hearing({
        Description: "Energy Committee of Conference Meeting -- H5175 and S3141"
      })
    )

    const event = await new HearingScraper().getEvent({ EventId: 5781 })

    expect(
      event.content.HearingAgendas[0].DocumentsInAgenda.map(d => d.BillNumber)
    ).toEqual(["S3141"])
  })

  it("keeps the agenda the API gives", async () => {
    const agenda = {
      DocumentsInAgenda: [
        {
          BillNumber: "H1",
          GeneralCourtNumber: 194,
          PrimarySponsor: { Id: "ABC1" },
          Title: "An Act on the agenda"
        }
      ],
      StartTime: "2026-07-31T11:00:00",
      EndTime: "2026-07-31T12:00:00",
      Topic: "Topic"
    }
    getHearing.mockResolvedValue(hearing({ HearingAgendas: [agenda] }))

    const event = await new HearingScraper().getEvent({ EventId: 5781 })

    expect(event.content.HearingAgendas).toEqual([agenda])
  })

  it("leaves the agenda empty when no bill is named", async () => {
    getHearing.mockResolvedValue(
      hearing({
        Description:
          "Pet equity, treatment and safety Conference Committee Meeting"
      })
    )

    const event = await new HearingScraper().getEvent({ EventId: 5781 })

    expect(event.content.HearingAgendas).toEqual([])
  })
})
