import {
  displayDistrictName,
  districtId,
  normalizeDistrictName
} from "./normalize"
import { parseSecDistricts } from "./parseSecDistricts"

const sourceUrl = "https://example.test/districts"

function buildSenateSnapshotHtml(districtCount: number) {
  const sections = Array.from({ length: districtCount }, (_, index) => {
    const districtNumber = index + 1
    return `<h2>Example Senate District ${districtNumber}</h2>
      <ul><li>Example Town ${districtNumber}</li></ul>
      <hr>`
  }).join("\n")

  return `<h1>Massachusetts Senatorial Districts</h1>${sections}`
}

function buildHouseSnapshotHtml(districtCount: number) {
  const sections = Array.from({ length: districtCount }, (_, index) => {
    const districtNumber = index + 1
    return `<h3>Example House District ${districtNumber}</h3>
      <ul><li>Example Town ${districtNumber}</li></ul>
      <hr>`
  }).join("\n")

  return `<h1>Massachusetts Representative Districts</h1>
    <h2>Example County</h2>
    ${sections}`
}

describe("district normalization", () => {
  it("normalizes district names across ordinal and punctuation variants", () => {
    expect(normalizeDistrictName("Ninth Hampden")).toBe("9 hampden")
    expect(normalizeDistrictName("9th Hampden")).toBe("9 hampden")
    expect(normalizeDistrictName("Thirty-Seventh Middlesex")).toBe(
      "37 middlesex"
    )
    expect(
      normalizeDistrictName("Berkshire, Hampden, Franklin, and Hampshire")
    ).toBe("berkshire hampden franklin hampshire")
  })

  it("builds firestore-safe district ids with the branch", () => {
    expect(districtId("House", "9th Hampden")).toBe("house-9-hampden")
    expect(districtId("Senate", "Third Bristol and Plymouth")).toBe(
      "senate-3-bristol-plymouth"
    )
  })

  it("converts House source headings to member-facing ordinal names", () => {
    expect(displayDistrictName("Ninth Hampden")).toBe("9th Hampden")
    expect(displayDistrictName("Thirty-Seventh Middlesex")).toBe(
      "37th Middlesex"
    )
    expect(displayDistrictName("Barnstable, Dukes, and Nantucket")).toBe(
      "Barnstable, Dukes, and Nantucket"
    )
  })
})

describe("parseSecDistricts", () => {
  it("parses the expected number of Senate and House districts", () => {
    expect(
      parseSecDistricts(buildSenateSnapshotHtml(40), {
        branch: "Senate",
        sourceUrl
      })
    ).toHaveLength(40)
    expect(
      parseSecDistricts(buildHouseSnapshotHtml(160), {
        branch: "House",
        sourceUrl
      })
    ).toHaveLength(160)
  })

  it("ignores the headings in the site's footer", () => {
    // The live pages wrap the list in <main> and end with a footer that has
    // an h2 and an h3 of its own.
    const page = (list: string) => `
      <div class="page-container">
        <main id="main-content">${list}</main>
        <div id="footer-background">
          <div class="global-footer">
            <div class="sec-footer-title"><h2>Example Secretary</h2></div>
            <div class="footer-connect">
              <h3>Connect with Us</h3>
              <div><ul><li><a href="#"></a></li></ul></div>
            </div>
          </div>
        </div>
      </div>`

    const senate = parseSecDistricts(page(buildSenateSnapshotHtml(40)), {
      branch: "Senate",
      sourceUrl
    })
    const house = parseSecDistricts(page(buildHouseSnapshotHtml(160)), {
      branch: "House",
      sourceUrl
    })

    expect(senate).toHaveLength(40)
    expect(house).toHaveLength(160)
    expect(
      [...senate, ...house].map(district => district.sourceDistrict)
    ).not.toEqual(
      expect.arrayContaining(["Example Secretary", "Connect with Us"])
    )
  })

  it("drops a heading that has no municipalities under it", () => {
    const html = `
      <h1>Massachusetts Senatorial Districts</h1>
      <h2>Example Senate District</h2>
      <ul><li>Example Town</li></ul>
      <h2>About This Page</h2>
      <p>Not a district.</p>`

    expect(
      parseSecDistricts(html, { branch: "Senate", sourceUrl }).map(
        district => district.sourceDistrict
      )
    ).toEqual(["Example Senate District"])
  })

  it("parses Senate h2 district sections and preserves split municipalities", () => {
    const html = `
      <h1>Massachusetts Senatorial Districts</h1>
      <h2>Third Bristol and Plymouth</h2>
      <ul>
        <li>Berkley</li>
        <li>Taunton:<br>Ward 1 Precincts A, B;<br>Ward 2;</li>
      </ul>
      <hr>
      <h2>Plymouth and Barnstable</h2>
      <ul>
        <li>Bourne</li>
        <li>Falmouth</li>
      </ul>
    `

    expect(parseSecDistricts(html, { branch: "Senate", sourceUrl })).toEqual([
      {
        id: "senate-3-bristol-plymouth",
        branch: "Senate",
        district: "Third Bristol and Plymouth",
        sourceDistrict: "Third Bristol and Plymouth",
        sourceUrl,
        municipalities: [
          { name: "Berkley", subdivisions: [] },
          {
            name: "Taunton",
            subdivisions: ["Ward 1 Precincts A, B", "Ward 2"]
          }
        ]
      },
      {
        id: "senate-plymouth-barnstable",
        branch: "Senate",
        district: "Plymouth and Barnstable",
        sourceDistrict: "Plymouth and Barnstable",
        sourceUrl,
        municipalities: [
          { name: "Bourne", subdivisions: [] },
          { name: "Falmouth", subdivisions: [] }
        ]
      }
    ])
  })

  it("parses House county h2 wrappers, district h3s, and cross-county h2 districts", () => {
    const html = `
      <h1>Massachusetts Representative Districts</h1>
      <h2>Barnstable County</h2>
      <h3>First Barnstable</h3>
      <ul>
        <li>Brewster</li>
        <li>Yarmouth:<br>Precincts 1, 2, 3;</li>
      </ul>
      <hr>
      <h2>Barnstable, Dukes, and Nantucket</h2>
      <ul>
        <li>Aquinnah</li>
        <li>Falmouth:<br>Precincts 1, 2, 6;</li>
      </ul>
      <h2>Middlesex County</h2>
      <h3>Thirty-Seventh Middlesex</h3>
      <ul>
        <li>Acton:<br>Precinct 6A;</li>
      </ul>
    `

    expect(parseSecDistricts(html, { branch: "House", sourceUrl })).toEqual([
      {
        id: "house-1-barnstable",
        branch: "House",
        district: "1st Barnstable",
        sourceDistrict: "First Barnstable",
        sourceUrl,
        municipalities: [
          { name: "Brewster", subdivisions: [] },
          { name: "Yarmouth", subdivisions: ["Precincts 1, 2, 3"] }
        ]
      },
      {
        id: "house-barnstable-dukes-nantucket",
        branch: "House",
        district: "Barnstable, Dukes, and Nantucket",
        sourceDistrict: "Barnstable, Dukes, and Nantucket",
        sourceUrl,
        municipalities: [
          { name: "Aquinnah", subdivisions: [] },
          { name: "Falmouth", subdivisions: ["Precincts 1, 2, 6"] }
        ]
      },
      {
        id: "house-37-middlesex",
        branch: "House",
        district: "37th Middlesex",
        sourceDistrict: "Thirty-Seventh Middlesex",
        sourceUrl,
        municipalities: [{ name: "Acton", subdivisions: ["Precinct 6A"] }]
      }
    ])
  })
})
