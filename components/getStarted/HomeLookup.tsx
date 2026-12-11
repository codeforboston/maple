import { useTranslation } from "next-i18next"
import styled from "styled-components"
import { Spinner } from "components/bootstrap"
import { useMemberSearch } from "components/db"
import {
  AddressLookup,
  LegislatorLookupResult
} from "components/legislatorLookup"
import { tidyAddress } from "components/legislatorLookup/format"
import { townName } from "./closeToHome"

const Found = styled.div`
  padding: 0.75rem;
  border: 1px solid var(--maple-color-blue-subtle-border);
  border-radius: var(--maple-radius-lg);
  background: var(--maple-color-blue-subtle-bg);

  p,
  ul {
    margin: 0 0 0.5rem;
    color: var(--maple-text-body);
  }
  ul {
    padding-left: 1.25rem;
  }
  .fine {
    font-size: 0.875rem;
    color: var(--maple-text-muted);
  }
  > :last-child {
    margin-bottom: 0;
  }
`

/**
 * The address box of the guided sign-up's step that asks where a person
 * lives: the profile's own lookup, which finds a representative and a senator
 * from a home address, with nothing saved. What it found is held by the tour,
 * which uses it on the next steps and saves the two legislators to the
 * profile once there is an account. It is its own chunk, so the list of
 * legislators loads only when the tour reaches the step.
 */
export default function HomeLookup({
  found,
  onFound
}: {
  /** What the last lookup found, kept by the tour while it is open. */
  found: LegislatorLookupResult | null
  onFound: (result: LegislatorLookupResult) => void
}) {
  const { t } = useTranslation("getStarted")
  const { index, loading } = useMemberSearch()

  if (loading)
    return (
      <Spinner animation="border" size="sm" role="status">
        <span className="visually-hidden">{t("home.loading")}</span>
      </Spinner>
    )
  if (!index) return <p role="alert">{t("home.failed")}</p>

  const seats = [
    ["representative", found?.representative],
    ["senator", found?.senator]
  ] as const
  return (
    <>
      {/* What was found is said once, below, where it also stays when the
          person comes back to the step. */}
      <AddressLookup index={index} onFound={onFound} foundNote={() => null} />
      <div aria-live="polite">
        {found && (
          <Found>
            <p>{t("home.found", { address: tidyAddress(found.address) })}</p>
            <ul>
              {seats.map(([role, seat]) =>
                seat ? (
                  <li key={role}>
                    {seat.member
                      ? t(`home.${role}`, {
                          name: seat.member.name,
                          district: seat.district
                        })
                      : t(`home.vacant.${role}`, { district: seat.district })}
                  </li>
                ) : null
              )}
              {found.municipality && (
                <li>
                  {t("home.town", { town: townName(found.municipality) })}
                </li>
              )}
            </ul>
            <p className="fine">{t("home.change")}</p>
          </Found>
        )}
      </div>
    </>
  )
}
