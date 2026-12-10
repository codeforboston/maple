// Run with `yarn test:lexicons`. Node's own test runner, not jest:
// @atproto/lexicon and its dependencies ship ESM only, which Node loads as is.
// Type-checked by lexicons/tsconfig.json, whose nodenext resolution can see
// that package's types where the root tsconfig's cannot.
import { Lexicons } from "@atproto/lexicon"
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { basename, join, relative } from "node:path"
import { describe, it } from "node:test"

const here = import.meta.dirname
const SAMPLE_AUTHORITY = "did:web:samples.invalid"
const PLE = "org.mapletestimony.ple"

const jsonFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter(f => f.endsWith(".json"))
    .map(f => join(dir, f))

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"))

const docs = jsonFiles(join(here, "org")).map(read)
const lexicons = new Lexicons(docs)

type Sample = { file: string; uri: string; record: any }

const samples: Sample[] = jsonFiles(join(here, "samples")).map(path => {
  const record = read(path)
  return {
    file: relative(here, path),
    record,
    uri: `at://${SAMPLE_AUTHORITY}/${record.$type}/${basename(path, ".json")}`
  }
})

const byUri = new Map(samples.map(s => [s.uri, s]))

/** Which record type each reference field must point at. Every at-uri
 * property in the ple lexicons needs an entry; the first test checks that. */
const refTypes: Record<string, string> = {
  jurisdiction: `${PLE}.jurisdiction`,
  sittingPeriod: `${PLE}.sittingPeriod`,
  procedure: `${PLE}.procedure`,
  parent: `${PLE}.body`,
  body: `${PLE}.body`,
  holder: `${PLE}.body`,
  issuer: `${PLE}.body`,
  measure: `${PLE}.measure`,
  receivedBy: `${PLE}.body`,
  meeting: `${PLE}.meeting`,
  person: `${PLE}.person`
}

/** Ids of the places in the procedure a measure's sitting period runs under. */
const placeIdsOf = (measureUri: string): string[] => {
  const measure = byUri.get(measureUri)!.record
  const period = byUri.get(measure.sittingPeriod)!.record
  return byUri.get(period.procedure)!.record.places.map((p: any) => p.id)
}

/** Every at-uri in a record, with the field name it sits under. */
function* references(
  value: unknown,
  field = ""
): Generator<{ field: string; uri: string }> {
  if (typeof value === "string" && value.startsWith("at://"))
    yield { field, uri: value }
  else if (Array.isArray(value))
    for (const item of value) yield* references(item, field)
  else if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value))
      yield* references(item, key)
}

/** Names of every at-uri property in a lexicon document. */
function* atUriProperties(value: unknown): Generator<string> {
  if (value && typeof value === "object")
    for (const [key, item] of Object.entries(value)) {
      if ((item as any)?.format === "at-uri") yield key
      yield* atUriProperties(item)
    }
}

describe("ple sample records", () => {
  it("exist, with unique record keys", () => {
    assert.ok(samples.length > 0)
    assert.equal(byUri.size, samples.length)
  })

  it("can check every reference field the ple lexicons define", () => {
    for (const doc of docs.filter(d => d.id.startsWith(`${PLE}.`)))
      for (const field of atUriProperties(doc.defs))
        assert.ok(refTypes[field], `${doc.id}: no target type for ${field}`)
  })

  for (const { file, record, uri } of samples)
    describe(file, () => {
      it("validates against its lexicon", () => {
        lexicons.assertValidRecord(record.$type, record)
      })

      it("refers only to sample records of the right type", () => {
        for (const { field, uri } of references(record)) {
          const target = byUri.get(uri)
          assert.ok(target, `${field}: ${uri} is not a sample record`)
          if (refTypes[field])
            assert.equal(
              target.record.$type,
              refTypes[field],
              `${field}: ${uri} is not a ${refTypes[field]}`
            )
        }
      })

      if (record.$type === `${PLE}.procedure`)
        it("has unique place ids, and transitions between them", () => {
          const ids = record.places.map((p: any) => p.id)
          assert.equal(new Set(ids).size, ids.length, "duplicate place id")
          for (const { from, to } of record.transitions)
            for (const id of [from, to])
              assert.ok(
                ids.includes(id),
                `transition names unknown place ${id}`
              )
        })

      if (record.$type === `${PLE}.sittingPeriod`)
        it("sets deadlines only for clocks its procedure has", () => {
          const procedure = byUri.get(record.procedure)!.record
          const clocks = (procedure.clocks ?? []).map((c: any) => c.id)
          for (const { clock } of record.deadlines ?? [])
            assert.ok(clocks.includes(clock), `unknown clock ${clock}`)
        })

      if (record.$type === `${PLE}.submission` && record.place)
        it("names a place in its measure's procedure", () => {
          assert.ok(record.measure, "a place needs a measure")
          assert.ok(
            placeIdsOf(record.measure).includes(record.place),
            `unknown place ${record.place}`
          )
        })

      if (record.$type === `${PLE}.meeting`)
        it("gives each agenda item a measure, a number or a topic", () => {
          record.agenda?.forEach((item: any, i: number) =>
            assert.ok(
              item.measure || item.identifier || item.topic,
              `agenda item ${i} is empty`
            )
          )
        })

      if (record.$type === `${PLE}.measure`)
        it("places and files events within its own procedure and identifiers", () => {
          const places = placeIdsOf(uri)
          const ids = record.identifiers.map((i: any) => i.value)
          for (const event of record.events) {
            for (const { place } of event.places ?? [])
              assert.ok(
                places.includes(place),
                `${event.date}: unknown place ${place}`
              )
            if (event.identifier)
              assert.ok(
                ids.includes(event.identifier),
                `${event.date}: unknown identifier ${event.identifier}`
              )
          }
        })

      if (record.$type === `${PLE}.measure`)
        it("gives a sponsor the member id of its person record", () => {
          for (const { name, memberId, person } of record.sponsors ?? [])
            if (person && memberId)
              assert.equal(
                byUri.get(person)!.record.memberId,
                memberId,
                `${name}: member id differs from ${person}`
              )
        })
    })
})
