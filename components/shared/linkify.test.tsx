import "@testing-library/jest-dom"
import { render, screen } from "@testing-library/react"
import { Linked } from "./Linked"
import { clip, linkify } from "./linkify"

const joined = (text: string) =>
  linkify(text)
    .map(p => p.text)
    .join("")

describe("linkify", () => {
  it("leaves words without an address as they are", () => {
    expect(linkify("No address here.")).toEqual([{ text: "No address here." }])
    expect(linkify("")).toEqual([])
  })

  it("finds an address and keeps the words around it", () => {
    expect(linkify("See https://example.org/laws/284 for more")).toEqual([
      { text: "See " },
      {
        text: "https://example.org/laws/284",
        href: "https://example.org/laws/284"
      },
      { text: " for more" }
    ])
  })

  it("ends an address before the bracket and comma it was written in", () => {
    const text =
      "now Chapter 284 (https://example.org/Laws/Acts/2026/Chapter284), sets"
    expect(linkify(text)[1]).toEqual({
      text: "https://example.org/Laws/Acts/2026/Chapter284",
      href: "https://example.org/Laws/Acts/2026/Chapter284"
    })
    expect(joined(text)).toBe(text)
  })

  it("keeps the brackets that are part of an address", () => {
    expect(linkify("https://example.org/wiki/Act_(law).")[0]).toEqual({
      text: "https://example.org/wiki/Act_(law)",
      href: "https://example.org/wiki/Act_(law)"
    })
  })

  it("ends an address before the full stop of its sentence", () => {
    expect(linkify("Read https://example.org/a?b=1&c=2.")[1].href).toBe(
      "https://example.org/a?b=1&c=2"
    )
  })

  it("sends an address written from www. to https", () => {
    expect(linkify("at www.example.org/page today")[1]).toEqual({
      text: "www.example.org/page",
      href: "https://www.example.org/page"
    })
  })

  it("finds every address, across lines", () => {
    const text = "https://example.org/one\nand http://example.com/two"
    expect(linkify(text).filter(p => p.href)).toHaveLength(2)
    expect(joined(text)).toBe(text)
  })

  it("links nothing but the web", () => {
    for (const text of [
      "javascript:alert(1)",
      "mailto:someone@example.org",
      "ftp://example.org/file",
      "https://",
      "https://nodot",
      "www.",
      "awww.example.org"
    ])
      expect(linkify(text).some(p => p.href)).toBe(false)
  })
})

describe("clip", () => {
  const pieces = linkify("See https://example.org/laws/284 for more")

  it("cuts the words where asked", () => {
    expect(clip(pieces, 2)).toEqual([{ text: "Se" }])
    expect(clip(pieces, 0)).toEqual([])
  })

  it("sends an address cut short to the whole of it", () => {
    expect(clip(pieces, 15)).toEqual([
      { text: "See " },
      { text: "https://exa", href: "https://example.org/laws/284" }
    ])
  })

  it("returns the whole when there is room for it", () => {
    expect(clip(pieces, 1000)).toEqual(pieces)
  })
})

describe("Linked", () => {
  it("shows an address as a link that opens in a new tab", () => {
    render(
      <p>
        <Linked text="See (https://example.org/laws/284), please" />
      </p>
    )
    const link = screen.getByRole("link", {
      name: "https://example.org/laws/284"
    })
    expect(link).toHaveAttribute("href", "https://example.org/laws/284")
    expect(link).toHaveAttribute("target", "_blank")
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow ugc")
    expect(link.parentElement).toHaveTextContent(
      "See (https://example.org/laws/284), please"
    )
  })

  it("writes markup in the words as words", () => {
    const { container } = render(
      <p>
        <Linked text={'<img src=x onerror="alert(1)"> https://example.org/a'} />
      </p>
    )
    expect(container.querySelector("img")).toBeNull()
    expect(screen.getAllByRole("link")).toHaveLength(1)
  })
})
