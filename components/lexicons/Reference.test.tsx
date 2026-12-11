import { render } from "@testing-library/react"
import { constraints, objectOf, shortField } from "./fields"
import { loadLexicons } from "./load"
import { Reference } from "./Reference"

jest.mock("next-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key })
}))

const docs = loadLexicons()

describe("lexicon reference", () => {
  it("shows every def and every field of every lexicon", () => {
    const { container } = render(<Reference lexicons={docs} />)
    for (const doc of docs)
      for (const [def, node] of Object.entries<any>(doc.defs)) {
        const section = container.querySelector(
          `[id="${shortField(doc.id)}-${def}"]`
        )
        expect(section).not.toBeNull()
        const object = objectOf(node)
        const shown = Array.from(
          section!.querySelectorAll("tbody td:first-child code"),
          c => c.textContent
        )
        expect(shown).toEqual(Object.keys(object.properties ?? {}))
      }
  })

  it("links every ref to a def on the page", () => {
    const { container } = render(<Reference lexicons={docs} />)
    const links = container.querySelectorAll<HTMLAnchorElement>("a[href^='#']")
    expect(links.length).toBeGreaterThan(docs.length)
    for (const a of Array.from(links))
      expect(
        container.querySelector(`[id="${a.getAttribute("href")!.slice(1)}"]`)
      ).not.toBeNull()
  })

  it("refuses a keyword it has no wording for", () => {
    expect(() => constraints({ type: "string", maxSize: 1 })).toThrow(/maxSize/)
    expect(constraints({ type: "array", minLength: 1, items: {} })).toEqual([
      "min 1 items"
    ])
  })
})
