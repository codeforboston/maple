/** @jest-environment node */
const mockFlags = { askMaple: true }
jest.mock("components/featureFlags", () => ({ flags: () => mockFlags }))

import { getServerSideProps } from "../../pages/chat/index"

test("/chat starts a new conversation", async () => {
  expect(await getServerSideProps({} as any)).toEqual({
    redirect: { destination: "/chat/new", permanent: false }
  })
})

test("/chat is not found with the flag off", async () => {
  mockFlags.askMaple = false
  expect(await getServerSideProps({} as any)).toEqual({ notFound: true })
  mockFlags.askMaple = true
})
