/** A run of someone's words: plain, or a web address with where it goes. */
export type Piece = { text: string; href?: string }

/** A web address as people write one out: from http://, https:// or www. to
 * the next space, quote or angle bracket. */
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi

/** What may end a sentence, a clause or an emphasis, and so is not the end
 * of an address written before it. */
const TRAILING = /[.,;:!?'*_~…]/

/** A closing bracket and the one that opens it. An address written inside
 * brackets ends before the closing one; an address with brackets of its own
 * keeps them. */
const OPENER: Record<string, string> = { ")": "(", "]": "[", "}": "{" }

const count = (s: string, ch: string) => s.split(ch).length - 1

/** The address in what ADDRESS matched, without the punctuation around it. */
function trimAddress(raw: string) {
  let end = raw.length
  while (end > 0) {
    const last = raw[end - 1]
    const kept = raw.slice(0, end)
    const opener = OPENER[last]
    if (TRAILING.test(last)) end--
    else if (opener && count(kept, last) > count(kept, opener)) end--
    else break
  }
  return raw.slice(0, end)
}

/** Where an address goes, or nothing for what only looks like one: http and
 * https alone, to a host with a dot in its name. */
function hrefOf(address: string) {
  const href = /^www\./i.test(address) ? `https://${address}` : address
  try {
    const url = new URL(href)
    const web = url.protocol === "http:" || url.protocol === "https:"
    return web && /[^.]\.[^.]/.test(url.hostname) ? href : undefined
  } catch {
    return undefined
  }
}

/** Someone's words in pieces, the web addresses in them apart from the
 * rest, so they can be shown as links. Joined, the pieces are the words as
 * written. */
export function linkify(text: string): Piece[] {
  const pieces: Piece[] = []
  let at = 0
  for (const match of text.matchAll(ADDRESS)) {
    const address = trimAddress(match[0])
    const href = hrefOf(address)
    if (!href) continue
    const start = match.index ?? 0
    if (start > at) pieces.push({ text: text.slice(at, start) })
    pieces.push({ text: address, href })
    at = start + address.length
  }
  if (at < text.length) pieces.push({ text: text.slice(at) })
  return pieces
}

/** The first `length` characters of the pieces. An address cut short still
 * goes where the whole of it does. */
export function clip(pieces: Piece[], length: number): Piece[] {
  const clipped: Piece[] = []
  let left = length
  for (const piece of pieces) {
    if (left <= 0) break
    clipped.push({ ...piece, text: piece.text.slice(0, left) })
    left -= piece.text.length
  }
  return clipped
}
