/**
 * Deterministic parts of the research brief: near-duplicate testimony, text similarity, and the
 * mechanical checks on what the model writes. No model calls here; all unit-tested.
 */
import { createHash } from "crypto"

// --- Text similarity ----------------------------------------------------------

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
}

/** k-word shingles; a text shorter than k words is one shingle. */
export function shingles(text: string, k = 5): Set<string> {
  const w = words(text)
  const out = new Set<string>()
  if (w.length === 0) return out
  if (w.length < k) return out.add(w.join(" "))
  for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(" "))
  return out
}

function overlap(a: Set<string>, b: Set<string>): number {
  const [small, large] = a.size <= b.size ? [a, b] : [b, a]
  let n = 0
  for (const s of small) if (large.has(s)) n++
  return n
}

/** Share of the shorter text found in the longer: catches a form letter with a paragraph added. */
export function containment(a: Set<string>, b: Set<string>): number {
  const min = Math.min(a.size, b.size)
  return min === 0 ? 0 : overlap(a, b) / min
}

/** Jaccard similarity of two texts' shingles, 0 to 1. */
export function textSimilarity(a: string, b: string): number {
  const sa = shingles(a)
  const sb = shingles(b)
  const union = sa.size + sb.size - overlap(sa, sb)
  return union === 0 ? 0 : overlap(sa, sb) / union
}

/**
 * Groups of two or more submissions with nearly the same text (form letters), largest first.
 * Collapsing is for display: every submission still counts.
 */
export function nearDuplicateGroups(
  items: { id: string; content: string }[],
  threshold = 0.8,
  minShingles = 15
): string[][] {
  const sets = items.map(i => shingles(i.content))
  const parent = items.map((_, i) => i)
  const find = (i: number): number =>
    parent[i] === i ? i : (parent[i] = find(parent[i]))
  for (let i = 0; i < items.length; i++) {
    if (sets[i].size < minShingles) continue
    for (let j = i + 1; j < items.length; j++) {
      if (sets[j].size < minShingles || find(i) === find(j)) continue
      if (containment(sets[i], sets[j]) >= threshold) parent[find(j)] = find(i)
    }
  }
  const groups = new Map<number, string[]>()
  items.forEach((item, i) => {
    const root = find(i)
    groups.set(root, [...(groups.get(root) ?? []), item.id])
  })
  return [...groups.values()]
    .filter(g => g.length > 1)
    .sort((a, b) => b.length - a.length)
}

// --- Checks on model output ---------------------------------------------------

/** What a brief's sentences may cite: everything in the data the brief was built from. */
export type Allowed = {
  billIds: Set<string>
  chapters: Set<string>
  /** "chapter/section" pairs */
  sections: Set<string>
  urls: Set<string>
  dollars: number[]
}

const ID = String.raw`(\d+[A-Z]{0,3})`

/** Every chapter number, and every "section N of [said] chapter M" pair, a text mentions. */
export function chapterMentions(text: string) {
  const chapters = new Set<string>()
  const sections = new Set<string>()
  for (const m of text.matchAll(
    new RegExp(String.raw`\bchapter\s+${ID}`, "gi")
  ))
    chapters.add(m[1].toUpperCase())
  for (const m of text.matchAll(
    new RegExp(
      String.raw`\bsection\s+${ID}\s+of\s+(?:said\s+)?chapter\s+${ID}`,
      "gi"
    )
  ))
    sections.add(`${m[2].toUpperCase()}/${m[1].toUpperCase()}`)
  return { chapters, sections }
}

const MULTIPLIER: Record<string, number> = {
  thousand: 1e3,
  million: 1e6,
  billion: 1e9
}

/** Dollar amounts in a text as numbers: "$5,000" → 5000, "$1.5 million" → 1500000. */
export function dollarValues(text: string): number[] {
  return [
    ...text.matchAll(
      /\$\s?(\d[\d,]*(?:\.\d+)?)(?:\s*(thousand|million|billion)\b)?/gi
    )
  ].map(
    m => Number(m[1].replace(/,/g, "")) * (MULTIPLIER[m[2]?.toLowerCase()] ?? 1)
  )
}

/**
 * Why a sentence the model wrote can't stand: each bill number, General Laws citation, link and
 * dollar amount in it must come from the brief's data. Empty when it passes.
 */
export function sentenceProblems(sentence: string, allowed: Allowed): string[] {
  const problems: string[] = []
  for (const m of sentence.matchAll(/\b([HS])\.?\s?(\d{1,5})\b/g)) {
    const id = `${m[1]}${m[2]}`
    if (!allowed.billIds.has(id)) problems.push(`bill ${id}`)
  }
  const { chapters, sections } = chapterMentions(sentence)
  for (const c of chapters)
    if (!allowed.chapters.has(c)) problems.push(`chapter ${c}`)
  // "chapter 111, section 5" as well as "section 5 of chapter 111"
  for (const m of sentence.matchAll(
    new RegExp(String.raw`\bchapter\s+${ID},?\s+section\s+${ID}`, "gi")
  ))
    sections.add(`${m[1].toUpperCase()}/${m[2].toUpperCase()}`)
  for (const s of sections)
    if (!allowed.sections.has(s)) problems.push(`section ${s}`)
  for (const m of sentence.matchAll(/https?:\/\/[^\s)\]]+/g)) {
    const url = m[0].replace(/[.,;:]+$/, "")
    if (!allowed.urls.has(url)) problems.push(`link ${url}`)
  }
  for (const d of dollarValues(sentence))
    if (!allowed.dollars.some(a => Math.abs(a - d) < 0.5))
      problems.push(`amount $${d}`)
  return problems
}

/** Straight quotes, one space: so a quote matches its source however the model spaced it. */
function normalizeQuoteText(s: string) {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, " ")
    .trim()
}

export const MAX_QUOTE_WORDS = 60

/** The quote, cleaned, if it appears word for word in the source; otherwise null. */
export function verbatimQuote(quote: string, source: string): string | null {
  const q = normalizeQuoteText(quote)
    .replace(/^["'….\s]+|["'….\s]+$/g, "")
    .trim()
  if (!q || q.split(" ").length > MAX_QUOTE_WORDS) return null
  return normalizeQuoteText(source).includes(q) ? q : null
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+(?=[A-Z"(])/)
    .map(s => s.trim())
    .filter(Boolean)
}

// --- Cache key ----------------------------------------------------------------------

/** JSON with sorted keys, so the same data always hashes the same. */
export function stableStringify(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .filter(k => (v as any)[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${stableStringify((v as any)[k])}`)
      .join(",")}}`
  return JSON.stringify(v ?? null)
}

export const sha256 = (s: string) =>
  createHash("sha256").update(s).digest("hex")
