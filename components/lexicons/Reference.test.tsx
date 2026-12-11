import { render } from "@testing-library/react"
import { constraints, Lexicons, shortField } from "./fields"
import { loadLexicons } from "./load"
import { Reference } from "./Reference"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const lexicons = new Lexicons(loadLexicons())

describe("lexicon reference", () => {
  it("makes a page of each record lexicon, and of nothing else", () => {
    const { container } = render(<Reference lexicons={lexicons} />)
    expect(
      Array.from(container.querySelectorAll("details[id]"), d => d.id)
    ).toEqual(lexicons.records().map(d => shortField(d.id)))
    expect(lexicons.records().length).toBeLessThan(lexicons.docs.length)
  })

  it("reaches every field of every def from some record's fields", () => {
    const { container } = render(<Reference lexicons={lexicons} />)
    const shown = new Set(
      Array.from(container.querySelectorAll("[data-field]"), e =>
        e.getAttribute("data-field")
      )
    )
    for (const f of lexicons.fields()) expect(shown).toContain(f.id)
  })

  it("refuses a keyword it has no wording for", () => {
    expect(() => constraints({ type: "string", maxSize: 1 })).toThrow(/maxSize/)
    expect(constraints({ type: "array", minLength: 1, items: {} })).toEqual([
      "min 1 items"
    ])
  })
})
