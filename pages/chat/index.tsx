import { GetServerSideProps } from "next"
import { flags } from "components/featureFlags"

/** /chat starts a new conversation. */
export default function ChatIndex() {
  return null
}

export const getServerSideProps: GetServerSideProps = async () =>
  flags().askMaple
    ? { redirect: { destination: "/chat/new", permanent: false } }
    : { notFound: true }
