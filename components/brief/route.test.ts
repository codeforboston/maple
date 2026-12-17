/** @jest-environment node */
import type { NextApiRequest, NextApiResponse } from "next"

jest.mock("components/chat/server", () => ({
  signedInUid: jest.fn(async () => "u-1"),
  agent: jest.fn()
}))
const mockFlags = { legislatorBrief: true }
jest.mock("components/featureFlags", () => ({ flags: () => mockFlags }))

import briefs from "../../pages/api/briefs"

const server = jest.requireMock("components/chat/server")

function call(req: Partial<NextApiRequest>) {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code
      return this
    },
    json(body: unknown) {
      this.body = body
      return this
    },
    end() {
      return this
    }
  }
  return Promise.resolve(
    briefs(
      { headers: {}, method: "POST", ...req } as NextApiRequest,
      res as unknown as NextApiResponse
    )
  ).then(() => res)
}

const upstream = (status: number, body: unknown = {}) =>
  ({ ok: status < 300, status, json: async () => body } as Response)

beforeEach(() => jest.clearAllMocks())

test("flag off: 404 before any sign-in check", async () => {
  mockFlags.legislatorBrief = false
  expect((await call({})).statusCode).toBe(404)
  expect(server.signedInUid).not.toHaveBeenCalled()
  mockFlags.legislatorBrief = true
})

test("signed out: 401; wrong method or body: 405 or 400", async () => {
  server.signedInUid.mockResolvedValueOnce(null)
  expect((await call({})).statusCode).toBe(401)
  expect((await call({ method: "GET" })).statusCode).toBe(405)
  expect(
    (await call({ body: { billId: "H.9001", court: 194 } })).statusCode
  ).toBe(400)
  expect(server.agent).not.toHaveBeenCalled()
})

test("passes the uid and bill to the agent and its answer back", async () => {
  server.agent.mockResolvedValueOnce(upstream(200, { billId: "H9001" }))
  const res = await call({ body: { billId: "H9001", court: 194 } })
  expect(res).toMatchObject({ statusCode: 200, body: { billId: "H9001" } })
  expect(server.agent).toHaveBeenCalledWith("/briefs", "u-1", {
    method: "POST",
    body: JSON.stringify({ billId: "H9001", court: 194 })
  })

  server.agent.mockResolvedValueOnce(upstream(429, { code: "BRIEF_BUDGET" }))
  expect(
    (await call({ body: { billId: "H9001", court: 194 } })).statusCode
  ).toBe(429)
  server.agent.mockResolvedValueOnce(upstream(500))
  expect(
    (await call({ body: { billId: "H9001", court: 194 } })).statusCode
  ).toBe(502)
  server.agent.mockRejectedValueOnce(new Error("down"))
  expect(
    (await call({ body: { billId: "H9001", court: 194 } })).statusCode
  ).toBe(502)
})
