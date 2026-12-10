import { GetStaticProps } from "next"
import { serverSideTranslations } from "next-i18next/serverSideTranslations"
import { flags } from "components/featureFlags"
import {
  LexiconExplorer,
  LexiconExplorerProps
} from "components/lexicons/LexiconExplorer"
import { loadPlaceKinds, loadSamples } from "components/lexicons/load"
import { createPage } from "../../components/page"

export default createPage<LexiconExplorerProps>({
  titleI18nKey: "titles.lexicons",
  Page: props => <LexiconExplorer {...props} />
})

/** Reads the sample records from the repo when the page is built, so a branch
 * shows its own lexicons. */
export const getStaticProps: GetStaticProps = async ctx => {
  if (!flags().pleLexicons) return { notFound: true }
  const locale = ctx.locale ?? ctx.defaultLocale ?? "en"
  return {
    props: {
      samples: loadSamples(),
      placeKinds: loadPlaceKinds(),
      ...(await serverSideTranslations(locale, [
        "auth",
        "common",
        "footer",
        "lexicons"
      ]))
    }
  }
}
