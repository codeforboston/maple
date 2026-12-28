import { useMemo } from "react"
import { clip, linkify } from "./linkify"

/** Words a person wrote, as plain text, with the web addresses in them as
 * links, each opening in a new tab: for a profile's "about" or a conference
 * input, which are not Markdown as bill testimony is (TestimonyContent). The
 * links are the public's, not MAPLE's, and say so to search engines
 * (nofollow, ugc). Cut to `upTo` characters, an address cut short still goes
 * where the whole of it does. */
export function Linked({ text, upTo }: { text: string; upTo?: number }) {
  const pieces = useMemo(() => linkify(text), [text])
  const shown = upTo === undefined ? pieces : clip(pieces, upTo)
  return (
    <>
      {shown.map((piece, i) =>
        piece.href ? (
          <a
            key={i}
            href={piece.href}
            target="_blank"
            rel="noopener noreferrer nofollow ugc"
          >
            {piece.text}
          </a>
        ) : (
          piece.text
        )
      )}
    </>
  )
}
