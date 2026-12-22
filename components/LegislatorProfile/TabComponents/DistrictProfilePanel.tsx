import { useTranslation } from "next-i18next"
import styled from "styled-components"
import {
  DATACOMMON_SOURCE_URL,
  followsTownLines,
  share
} from "functions/src/districtProfiles/aggregate"
import { CENSUS_SOURCE_URL } from "functions/src/districtProfiles/census"
import type {
  CensusMetrics,
  DistrictProfileMunicipality
} from "functions/src/districtProfiles/types"
import { TabBlock } from "../LegislatorComponents"
import type { DistrictProfile } from "components/db"

const districtColor = "var(--maple-brand-primary, #1a3185)"
const statewideColor = "#8c98c2"

const Label = styled.div`
  color: var(--maple-text-muted, #64748b);
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.07em;
  line-height: 1.4;
  text-transform: uppercase;
`

const Figure = styled.div`
  color: var(--maple-brand-primary-strong, #12266f);
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.2;
`

const Track = styled.div`
  background: #eef1f6;
  border-radius: 999px;
  flex: 1 1 auto;
  height: 10px;
  min-width: 3rem;
`

const Fill = styled.div<{ $color: string; $fraction: number }>`
  background: ${props => props.$color};
  border-radius: 999px;
  height: 10px;
  width: ${props => Math.min(Math.max(props.$fraction, 0), 1) * 100}%;
`

const Swatch = styled.span<{ $color: string }>`
  background: ${props => props.$color};
  border-radius: 999px;
  display: inline-block;
  height: 10px;
  width: 28px;
`

const BarValue = styled.div`
  flex: 0 0 12.5rem;
  font-size: 0.875rem;
`

const PartialNote = styled.p`
  background: #ffe7cc;
  border: 1px solid #ffcf99;
  border-radius: 8px;
  color: #663600;
  padding: 0.75rem 1rem;
`

const SourceBox = styled.div`
  background: #e8efff;
  border: 1px solid #c9d8ff;
  border-radius: 8px;
  color: #1d3f8a;
  font-size: 0.875rem;
  padding: 0.75rem 1rem;
`

const count = (value: number) => Math.round(value).toLocaleString("en-US")

const dollars = (value: number) => `$${count(value)}`

/** "$1.16 billion". Currency formatting has no long compact form. */
const largeDollars = (value: number) =>
  `$${new Intl.NumberFormat("en-US", {
    notation: "compact",
    compactDisplay: "long",
    maximumFractionDigits: 2
  }).format(value)}`

const percent = (fraction: number | null) =>
  fraction == null ? "–" : `${(fraction * 100).toFixed(1)}%`

/** "2020-24" as "2020–24". */
const period = (value: string) => value.replace("-", "–")

const nameList = (names: string[]) =>
  new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(
    names
  )

const medianIncome = (area: {
  medianHouseholdIncome: number | null
  medianIncomeTopCoded: boolean
}) =>
  area.medianHouseholdIncome == null
    ? "–"
    : area.medianIncomeTopCoded
    ? "$250,000+"
    : dollars(area.medianHouseholdIncome)

type Comparison = {
  label: string
  district: number | null
  statewide: number | null
}

function ComparisonCard({
  title,
  rows,
  note,
  areaLabel
}: {
  title: string
  rows: Comparison[]
  note: string
  /** What the darker bar measures: "in this district", for example. */
  areaLabel: string
}) {
  const { t } = useTranslation("legislators")

  return (
    <div className="col">
      <TabBlock className="h-100 mb-0">
        <h3 className="h5 fw-bold mb-3">{title}</h3>
        {rows.map(row => (
          <div className="mb-3" key={row.label}>
            <div className="fw-bold mb-1">{row.label}</div>
            <div className="d-flex align-items-center gap-2 mb-1">
              <Track aria-hidden="true">
                <Fill $color={districtColor} $fraction={row.district ?? 0} />
              </Track>
              <BarValue>
                <strong>{percent(row.district)}</strong> {areaLabel}
              </BarValue>
            </div>
            <div className="d-flex align-items-center gap-2">
              <Track aria-hidden="true">
                <Fill $color={statewideColor} $fraction={row.statewide ?? 0} />
              </Track>
              <BarValue>
                {percent(row.statewide)} {t("districtProfile.statewide")}
              </BarValue>
            </div>
          </div>
        ))}
        <p className="small mb-0">{note}</p>
      </TabBlock>
    </div>
  )
}

function KeyFigure({
  label,
  figure,
  note
}: {
  label: string
  figure: string
  note: string
}) {
  return (
    <div className="col">
      <TabBlock className="h-100 mb-0">
        <Label>{label}</Label>
        <Figure>{figure}</Figure>
        <div className="small">{note}</div>
      </TabBlock>
    </div>
  )
}

function useMedianIncomeNote(district: CensusMetrics, state: CensusMetrics) {
  const { t } = useTranslation("legislators")
  const statewide = t("districtProfile.keyFigures.medianIncomeStatewide", {
    statewide: medianIncome(state)
  })

  if (district.medianHouseholdIncome == null) {
    return t("districtProfile.keyFigures.medianIncomeUnavailable")
  }
  if (district.medianHouseholdIncomeMoe == null) return statewide
  return [
    t("districtProfile.keyFigures.marginOfError", {
      margin: dollars(district.medianHouseholdIncomeMoe)
    }),
    statewide
  ].join(" ")
}

function useStateAidNote(municipalities: DistrictProfileMunicipality[]) {
  const { t } = useTranslation("legislators")
  const ranked = municipalities
    .map(m => ({ name: m.name, aid: share(m.stateAid, m.revenueTotal) }))
    .filter((m): m is { name: string; aid: number } => m.aid != null)
    .sort((a, b) => a.aid - b.aid)

  if (ranked.length < 2) return ""
  const low = ranked[0]
  const high = ranked[ranked.length - 1]
  return t("districtProfile.budgets.range", {
    low: percent(low.aid),
    lowName: low.name,
    high: percent(high.aid),
    highName: high.name
  })
}

/**
 * Who lives in a legislative district and how it compares with
 * Massachusetts. The district's own figures are the Census Bureau's, which
 * it publishes for every state legislative district. The cities and towns
 * table and Town Budgets are by municipality, from MAPC DataCommon; a city or
 * town that is only partly in the district is shown in full, and the panel
 * says so.
 */
export function DistrictProfilePanel({
  profile
}: {
  profile: DistrictProfile
}) {
  const { t } = useTranslation("legislators")
  const { census, statewideCensus, municipalities, vintages } = profile
  const exact = followsTownLines(profile)
  const partial = municipalities.filter(m => m.partial)
  const medianNote = useMedianIncomeNote(census, statewideCensus)
  const stateAidNote = useStateAidNote(municipalities)
  const inThisDistrict = t("districtProfile.inThisDistrict")

  const compare = (
    key: string,
    pick: (metrics: CensusMetrics) => [number, number]
  ): Comparison => ({
    label: t(`districtProfile.rows.${key}`),
    district: share(...pick(census)),
    statewide: share(...pick(statewideCensus))
  })

  const compareRevenue = (
    key: string,
    pick: (revenue: DistrictProfile["revenue"]) => number
  ): Comparison => ({
    label: t(`districtProfile.rows.${key}`),
    district: share(pick(profile.revenue), profile.revenue.total),
    statewide: share(
      pick(profile.statewideRevenue),
      profile.statewideRevenue.total
    )
  })

  return (
    <section className="mt-4" aria-labelledby="district-profile-title">
      <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
        <h2 id="district-profile-title" className="h3 fw-bold mb-0 flex-grow-1">
          {t("districtProfile.title")}
        </h2>
        <div className="d-flex flex-wrap gap-3 small">
          <span className="d-flex align-items-center gap-2">
            <Swatch aria-hidden="true" $color={districtColor} />
            {t("districtProfile.legendDistrict")}
          </span>
          <span className="d-flex align-items-center gap-2">
            <Swatch aria-hidden="true" $color={statewideColor} />
            {t("districtProfile.legendStatewide")}
          </span>
        </div>
      </div>

      <div className="row row-cols-1 row-cols-sm-2 g-3 mb-3">
        <KeyFigure
          label={t("districtProfile.keyFigures.residents")}
          figure={count(census.residents)}
          note={
            census.residentsMoe == null
              ? t("districtProfile.keyFigures.residentsNote", {
                  period: period(vintages.acs)
                })
              : t("districtProfile.keyFigures.residentsNoteMargin", {
                  period: period(vintages.acs),
                  margin: count(census.residentsMoe)
                })
          }
        />
        <KeyFigure
          label={t("districtProfile.keyFigures.households")}
          figure={count(census.housing.households)}
          note={t("districtProfile.keyFigures.householdsTenure", {
            owners: percent(
              share(census.housing.ownerHouseholds, census.housing.households)
            ),
            renters: percent(
              share(census.housing.renterHouseholds, census.housing.households)
            )
          })}
        />
        <KeyFigure
          label={t("districtProfile.keyFigures.medianIncome")}
          figure={medianIncome(census)}
          note={medianNote}
        />
        <KeyFigure
          label={t("districtProfile.keyFigures.municipalities")}
          figure={count(municipalities.length)}
          note={
            exact
              ? t("districtProfile.keyFigures.municipalitiesNote")
              : t("districtProfile.keyFigures.municipalitiesPartialNote", {
                  whole: municipalities.length - partial.length,
                  part: partial.length
                })
          }
        />
      </div>

      <div className="row row-cols-1 row-cols-xl-2 g-3 mb-3">
        <ComparisonCard
          title={t("districtProfile.age.title")}
          areaLabel={inThisDistrict}
          note={t("districtProfile.age.note")}
          rows={[
            compare("under18", m => [m.age.under18, m.residents]),
            compare("age18to34", m => [m.age.age18to34, m.residents]),
            compare("age35to64", m => [m.age.age35to64, m.residents]),
            compare("age65plus", m => [m.age.age65plus, m.residents])
          ]}
        />
        <ComparisonCard
          title={t("districtProfile.housing.title")}
          areaLabel={inThisDistrict}
          note={t("districtProfile.housing.note")}
          rows={[
            compare("renters", m => [
              m.housing.renterHouseholds,
              m.housing.households
            ]),
            compare("singleFamily", m => [
              m.housing.singleFamilyHouseholds,
              m.housing.households
            ]),
            compare("costBurdened", m => [
              m.housing.costBurdened,
              m.housing.costBurdenUniverse
            ]),
            compare("rentersCostBurdened", m => [
              m.housing.renterCostBurdened,
              m.housing.renterCostBurdenUniverse
            ])
          ]}
        />
        <ComparisonCard
          title={t("districtProfile.commute.title")}
          areaLabel={inThisDistrict}
          note={t("districtProfile.commute.note")}
          rows={[
            compare("driveAlone", m => [
              m.commute.driveAlone,
              m.commute.commuters
            ]),
            compare("carpool", m => [m.commute.carpool, m.commute.commuters]),
            compare("transit", m => [m.commute.transit, m.commute.commuters]),
            compare("walk", m => [m.commute.walk, m.commute.commuters]),
            compare("hourOrMore", m => [
              m.commute.hourOrMore,
              m.commute.commuters
            ])
          ]}
        />
        <ComparisonCard
          title={t("districtProfile.budgets.title")}
          areaLabel={t("districtProfile.inItsCommunities")}
          note={[
            t("districtProfile.budgets.note", {
              year: vintages.fiscalYear,
              total: largeDollars(profile.revenue.total)
            }),
            exact ? "" : t("districtProfile.budgets.partial"),
            stateAidNote,
            t("districtProfile.budgets.caveat")
          ]
            .filter(Boolean)
            .join(" ")}
          rows={[
            compareRevenue("propertyTax", r => r.propertyTax),
            compareRevenue("stateAid", r => r.stateAid),
            compareRevenue("localReceipts", r => r.localReceipts)
          ]}
        />
      </div>

      <TabBlock className="mb-3">
        <h3 className="h5 fw-bold mb-3">{t("districtProfile.towns.title")}</h3>
        {!exact && (
          <PartialNote>
            {t("districtProfile.towns.partialNote", {
              names: nameList(partial.map(m => m.name).sort())
            })}
          </PartialNote>
        )}
        <div className="table-responsive">
          <table className="table table-sm align-middle mb-0">
            <thead>
              <tr>
                <th scope="col">{t("districtProfile.towns.name")}</th>
                {!exact && (
                  <th scope="col">{t("districtProfile.towns.inDistrict")}</th>
                )}
                <th scope="col" className="text-end">
                  {t("districtProfile.towns.residents")}
                </th>
                {exact && (
                  <th scope="col" style={{ minWidth: "9rem" }}>
                    {t("districtProfile.towns.share")}
                  </th>
                )}
                <th scope="col" className="text-end">
                  {t("districtProfile.towns.medianIncome")}
                </th>
                <th scope="col" className="text-end">
                  {t("districtProfile.towns.renters")}
                </th>
                <th scope="col" className="text-end">
                  {t("districtProfile.towns.stateAid")}
                </th>
              </tr>
            </thead>
            <tbody>
              {municipalities.map(m => {
                const residentShare = share(m.residents, census.residents)
                return (
                  <tr key={m.name}>
                    <th scope="row">{m.name}</th>
                    {!exact && (
                      <td>
                        {m.partial
                          ? t("districtProfile.towns.part")
                          : t("districtProfile.towns.whole")}
                      </td>
                    )}
                    <td className="text-end">{count(m.residents)}</td>
                    {exact && (
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <Track aria-hidden="true">
                            <Fill
                              $color={districtColor}
                              $fraction={residentShare ?? 0}
                            />
                          </Track>
                          <span className="small">
                            {percent(residentShare)}
                          </span>
                        </div>
                      </td>
                    )}
                    <td className="text-end">{medianIncome(m)}</td>
                    <td className="text-end">
                      {percent(share(m.renterHouseholds, m.households))}
                    </td>
                    <td className="text-end">
                      {percent(share(m.stateAid, m.revenueTotal))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </TabBlock>

      <TabBlock className="mb-3">
        <h3 className="h6 fw-bold text-uppercase">
          {t("districtProfile.method.title")}
        </h3>
        <p>
          {t("districtProfile.method.district", {
            period: period(vintages.acs)
          })}
        </p>
        <p className="mb-0">
          {[
            t("districtProfile.method.towns", {
              period: period(vintages.municipalAcs)
            }),
            exact ? "" : t("districtProfile.method.partial")
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      </TabBlock>

      <SourceBox>
        {t("districtProfile.credit.before")}
        <a href={CENSUS_SOURCE_URL} target="_blank" rel="noreferrer">
          {t("districtProfile.credit.census")}
        </a>
        {t("districtProfile.credit.between")}
        <a href={DATACOMMON_SOURCE_URL} target="_blank" rel="noreferrer">
          {t("districtProfile.credit.datacommon")}
        </a>
        {t("districtProfile.credit.after")}
      </SourceBox>
    </section>
  )
}
