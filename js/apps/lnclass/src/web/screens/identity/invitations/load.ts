import type { InvitationModel } from "#contracts/identity/invitations.ts"
import { callApi, ScreenError } from "#web/lib/api.ts"
import { serverRequest } from "#web/lib/server-request.ts"

/** Un lien expiré (410) ou lu trop souvent (429) garde son écran, au même statut que Rails. */
export async function loadInvitation(path: string): Promise<InvitationModel> {
  const { ok, status, body } = await callApi(path)
  const server = serverRequest()
  if (!ok && server) server.status = status
  if (!ok && status !== 410 && status !== 429) throw new ScreenError(status)
  return body as InvitationModel
}
