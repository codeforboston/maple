import { NextApiRequest, NextApiResponse } from "next"
import { z } from "zod"
import { agent, signedInUid } from "components/chat/server"
import { flags } from "components/featureFlags"

/**
 * DELETE: the conversation, its history and its memories (the service checks the owner; others
 * get 404). 409 if a running answer would not stop.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (!flags().askMaple) return res.status(404).end()
  if (req.method !== "DELETE") return res.status(405).end()
  const uid = await signedInUid(req)
  if (!uid) return res.status(401).end()
  const id = z.string().uuid().safeParse(req.query.id)
  if (!id.success) return res.status(404).end()

  const upstream = await agent(`/threads/${id.data}`, uid, { method: "DELETE" })
  if (upstream.ok) return res.status(204).end()
  return res
    .status([404, 409].includes(upstream.status) ? upstream.status : 502)
    .end()
}
