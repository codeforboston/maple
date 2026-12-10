import { GetServerSideProps } from "next"
import { serverSideTranslations } from "next-i18next/serverSideTranslations"
import { requireAuth } from "components/auth/service"
import { BillBriefPage } from "components/brief/BillBrief"
import { flags } from "components/featureFlags"
import { createPage } from "components/page"

/** /brief/[court]/[billId]: the research brief on a bill, for signed-in users (beta). */
export default createPage({
  titleI18nKey: "navigation.billBrief",
  Page: requireAuth(BillBriefPage)
})

export const getServerSideProps: GetServerSideProps = async ({ locale }) => {
  if (!flags().legislatorBrief) return { notFound: true }
  return {
    props: await serverSideTranslations(locale ?? "en", [
      "auth",
      "brief",
      "common",
      "footer"
    ])
  }
}
