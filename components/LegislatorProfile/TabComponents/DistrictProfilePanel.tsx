import { useTranslation } from "next-i18next"
import styled from "styled-components"
import {
  followsTownLines,
  share
} from "functions/src/districtProfiles/aggregate"
import type {
  DistrictMetrics,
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

const signedPercent = (fraction: number) =>
  `${fraction >= 0 ? "+" : "−"}${(Math.abs(fraction) * 100).toFixed(1)}%`

/** "2020-24" as "2020–24". */
const period = (value: string) => value.replace("-", "–")

const medianIncome = (m: DistrictProfileMunicipality) =>
  m.medianHouseholdIncome == null
    ? "–"
    : m.medianIncomeTopCoded
    ? "$250,000+"
    : dollars(m.medianHouseholdIncome)

const change = (metrics: DistrictMetrics) =>
  metrics.residentsBaseline == null
    ? null
    : share(
        metrics.residents - metrics.residentsBaseline,
        metrics.residentsBaseline
      )

const nameList = (names: string[]) =>
  new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(
    names
  )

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
  /** "in this district", or "in these communities" for a split district. */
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

function useMedianIncomeFigure(municipalities: DistrictProfileMunicipality[]) {
  const { t } = useTranslation("legislators")
  const known = municipalities
    .filter(m => m.medianHouseholdIncome != null)
    .sort(
      (a, b) => (a.medianHouseholdIncome ?? 0) - (b.medianHouseholdIncome ?? 0)
    )

  if (known.length === 0) {
    return {
      figure: "–",
      note: t("districtProfile.keyFigures.medianIncomeUnavailable")
    }
  }
  const low = known[0]
  const high = known[known.length - 1]
  if (known.length === 1 || medianIncome(low) === medianIncome(high)) {
    return {
      figure: medianIncome(low),
      note:
        municipalities.length === 1
          ? t("districtProfile.keyFigures.medianIncomeSingleNote", {
              name: low.name
            })
          : t("districtProfile.keyFigures.medianIncomeNote")
    }
  }
  return {
    figure: t("districtProfile.keyFigures.medianIncomeRange", {
      low: medianIncome(low),
      high: medianIncome(high)
    }),
    note: t("districtProfile.keyFigures.medianIncomeNote")
  }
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
 * Who lives in a district's cities and towns and how they compare with
 * Massachusetts, from MAPC DataCommon. The data is by municipality. For a
 * district that follows town lines the totals are the district's own. For one
 * that takes only part of a city or town, that municipality is counted in
 * full, and the panel says its figures describe the communities, not the
 * district.
 */
export function DistrictProfilePanel({
  profile
}: {
  profile: DistrictProfile
}) {
  const { t } = useTranslation("legislators")
  const { totals, statewide, municipalities, vintages } = profile
  const exact = followsTownLines(profile)
  const partial = municipalities.filter(m => m.partial)
  const areaLabel = exact
    ? t("districtProfile.inThisDistrict")
    : t("districtProfile.inTheseCommunities")
  const districtChange = change(totals)
  const statewideChange = change(statewide)
  const median = useMedianIncomeFigure(municipalities)
  const stateAidNote = useStateAidNote(municipalities)

  const compare = (
    key: string,
    pick: (metrics: DistrictMetrics) => [number, number]
  ): Comparison => ({
    label: t(`districtProfile.rows.${key}`),
    district: share(...pick(totals)),
    statewide: share(...pick(statewide))
  })

  return (
    <section className="mt-4" aria-labelledby="district-profile-title">
      <div className="d-flex flex-wrap align-items-end gap-3 mb-3">
        <h2 id="district-profile-title" className="h3 fw-bold mb-0 flex-grow-1">
          {exact
            ? t("districtProfile.title")
            : t("districtProfile.titleCommunities")}
        </h2>
        <div className="d-flex flex-wrap gap-3 small">
          <span className="d-flex align-items-center gap-2">
            <Swatch aria-hidden="true" $color={districtColor} />
            {exact
              ? t("districtProfile.legendDistrict")
              : t("districtProfile.legendCommunities")}
          </span>
          <span className="d-flex align-items-center gap-2">
            <Swatch aria-hidden="true" $color={statewideColor} />
            {t("districtProfile.legendStatewide")}
          </span>
        </div>
      </div>

      {!exact && (
        <PartialNote>
          {t("districtProfile.partialNote", {
            names: nameList(partial.map(m => m.name).sort())
          })}
        </PartialNote>
      )}

      <div className="row row-cols-1 row-cols-sm-2 g-3 mb-3">
        <KeyFigure
          label={
            exact
              ? t("districtProfile.keyFigures.residents")
              : t("districtProfile.keyFigures.residentsCommunities")
          }
          figure={count(totals.residents)}
          note={
            districtChange != null &&
            statewideChange != null &&
            vintages.acsBaseline
              ? t("districtProfile.keyFigures.residentsChange", {
                  change: signedPercent(districtChange),
                  baseline: period(vintages.acsBaseline),
                  statewide: signedPercent(statewideChange)
                })
              : t("districtProfile.keyFigures.residentsNote", {
                  period: period(vintages.acs)
                })
          }
        />
        <KeyFigure
          label={
            exact
              ? t("districtProfile.keyFigures.households")
              : t("districtProfile.keyFigures.householdsCommunities")
          }
          figure={count(totals.housing.households)}
          note={t("districtProfile.keyFigures.householdsTenure", {
            owners: percent(
              share(totals.housing.ownerHouseholds, totals.housing.households)
            ),
            renters: percent(
              share(totals.housing.renterHouseholds, totals.housing.households)
            )
          })}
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
        <KeyFigure
          label={t("districtProfile.keyFigures.medianIncome")}
          figure={median.figure}
          note={median.note}
        />
      </div>

      <TabBlock className="mb-3">
        <h3 className="h5 fw-bold mb-3">{t("districtProfile.towns.title")}</h3>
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
                <th scope="col" style={{ minWidth: "9rem" }}>
                  {exact
                    ? t("districtProfile.towns.share")
                    : t("districtProfile.towns.shareCommunities")}
                </th>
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
                const residentShare = share(m.residents, totals.residents)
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
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        <Track aria-hidden="true">
                          <Fill
                            $color={districtColor}
                            $fraction={residentShare ?? 0}
                          />
                        </Track>
                        <span className="small">{percent(residentShare)}</span>
                      </div>
                    </td>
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

      <div className="row row-cols-1 row-cols-xl-2 g-3 mb-3">
        <ComparisonCard
          title={t("districtProfile.age.title")}
          areaLabel={areaLabel}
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
          areaLabel={areaLabel}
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
          areaLabel={areaLabel}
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
          areaLabel={areaLabel}
          note={[
            t(
              exact
                ? "districtProfile.budgets.note"
                : "districtProfile.budgets.noteCommunities",
              {
                year: vintages.fiscalYear,
                total: largeDollars(totals.revenue.total)
              }
            ),
            stateAidNote,
            t("districtProfile.budgets.caveat")
          ]
            .filter(Boolean)
            .join(" ")}
          rows={[
            compare("propertyTax", m => [
              m.revenue.propertyTax,
              m.revenue.total
            ]),
            compare("stateAid", m => [m.revenue.stateAid, m.revenue.total]),
            compare("localReceipts", m => [
              m.revenue.localReceipts,
              m.revenue.total
            ])
          ]}
        />
      </div>

      <TabBlock className="mb-3">
        <h3 className="h6 fw-bold text-uppercase">
          {t("districtProfile.method.title")}
        </h3>
        <p>{t("districtProfile.method.source")}</p>
        <p>
          {exact
            ? t("districtProfile.method.totals")
            : t("districtProfile.method.totalsCommunities")}
        </p>
        <p className="mb-0">
          {t("districtProfile.method.estimates", {
            period: period(vintages.acs)
          })}
        </p>
      </TabBlock>

      <SourceBox>
        {t("districtProfile.credit.before")}
        <a href={profile.sourceUrl} target="_blank" rel="noreferrer">
          {profile.sourceName}
        </a>
        {t("districtProfile.credit.after")}
      </SourceBox>
    </section>
  )
}
