import { GetServerSideProps } from "next"
import { serverSideTranslations } from "next-i18next/serverSideTranslations"
import { flags } from "components/featureFlags"
import { createPage } from "components/page"
import { sessionLawData } from "components/wrapped/data"
import { loadWrappedConferences } from "components/wrapped/load"
import type { WrappedPageProps } from "components/wrapped/types"
import { Wrapped } from "components/wrapped/Wrapped"

/** Legislature Wrapped: a recap of the laws a session made. */
export default createPage<WrappedPageProps>({
  titleI18nKey: "titles.wrapped",
  Page: props => <Wrapped {...props} />
})

export const getServerSideProps: GetServerSideProps<
  WrappedPageProps
> = async ctx => {
  if (!flags().legislatureWrapped) return { notFound: true }
  const court = Number(ctx.params?.court)
  const data = Number.isInteger(court) ? sessionLawData(court) : null
  if (!data) return { notFound: true }

  // The laws change only with a deploy; the conferences, with each sync.
  ctx.res.setHeader(
    "Cache-Control",
    "public, s-maxage=600, stale-while-revalidate=3600"
  )
  const locale = ctx.locale ?? ctx.defaultLocale ?? "en"
  const [conferences, translations] = await Promise.all([
    loadWrappedConferences(court),
    serverSideTranslations(locale, ["auth", "common", "footer", "wrapped"])
  ])
  return { props: { data, conferences, ...translations } }
}
