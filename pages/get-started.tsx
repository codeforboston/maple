import { GetServerSideProps } from "next"
import { serverSideTranslations } from "next-i18next/serverSideTranslations"
import { flags } from "components/featureFlags"
import { GuidedSignUp } from "components/getStarted/GuidedSignUp"
import { createPage } from "../components/page"

/** The guided sign-up: a short tour that ends in an account. */
export default createPage({
  titleI18nKey: "titles.get_started",
  Page: () => <GuidedSignUp />
})

export const getServerSideProps: GetServerSideProps = async ctx => {
  // Off by default outside development. As with flags read in the browser
  // (useFlags), ?guidedSignUp=enabled opens it for one visit.
  const enabled = flags().guidedSignUp || ctx.query.guidedSignUp === "enabled"
  if (!enabled) return { notFound: true }

  const locale = ctx.locale ?? ctx.defaultLocale ?? "en"
  return {
    props: await serverSideTranslations(locale, [
      "auth",
      "common",
      "footer",
      "editProfile",
      "getStarted",
      "homepage",
      "learn",
      "profile"
    ])
  }
}
