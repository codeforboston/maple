import { readFileSync, readdirSync } from "fs"
import { basename, join } from "path"
import type { Lexicon } from "./fields"
import type { Sample } from "./records"

/** The authority the sample records' at-uris use (lexicons/samples.test.mts). */
const SAMPLE_AUTHORITY = "did:web:samples.invalid"

const LEXICONS = join(process.cwd(), "lexicons")

const jsonFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(f => f.endsWith(".json"))
    .sort()
    .map(f => join(dir, f))

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"))

/** Every ple sample record in the repo, read when the page is built. */
export const loadSamples = (): Sample[] =>
  jsonFiles(join(LEXICONS, "samples")).map(path => {
    const record = read(path)
    return {
      uri: `at://${SAMPLE_AUTHORITY}/${record.$type}/${basename(
        path,
        ".json"
      )}`,
      record
    }
  })

/** Every lexicon in the repo, in path order. */
export const loadLexicons = (): Lexicon[] =>
  jsonFiles(join(LEXICONS, "org")).map(read)
