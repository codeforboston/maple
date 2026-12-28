import { createPage } from "../../components/page"
import { createGetStaticTranslationProps } from "components/translations"
import TestimonyInThe21stCentury from "components/about/TestimonyInThe21stCentury/TestimonyInThe21stCentury"

export default createPage({
  titleI18nKey: "titles.testimony_in_the_21st_century",
  Page: () => {
    return <TestimonyInThe21stCentury />
  }
})

export const getStaticProps = createGetStaticTranslationProps([
  "auth",
  "common",
  "footer",
  "testimony21stCentury"
])
