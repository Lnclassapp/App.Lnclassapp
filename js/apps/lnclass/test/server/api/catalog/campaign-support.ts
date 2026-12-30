import { create } from "@lnclass/db/testing"
import type { PracticeReply } from "#contracts/catalog/practice-checks.ts"
import type { RevisionCampaignModel } from "#contracts/catalog/revision-campaigns.ts"
import type { Client } from "../../../support/index.ts"

export const INVITE = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234"
export const NEW_INVITE = "https://chat.whatsapp.com/ZyXwVuTsRqPoNmLkJi9876"
export const ANSWER = { "0": { blanks: { "0": "4,8" } } }
export const PHONE = "0701020304"

type Given = { short_path?: string; status?: "draft" | "active" | "closed" }
/** Une campagne ouverte, avec son groupe WhatsApp, sur cette notion. */
export async function createCampaign(essential: { id: number }, { status = "active", ...given }: Given = {}) {
  const author = await create("users", { role: "team", team_role: "content" })
  const published_at = status === "draft" ? null : new Date()
  const campaign = await create("revision_campaigns", { essential_id: essential.id, author_id: author.id, status, published_at, ...given })
  return { ...campaign, destination: await addDestination(campaign, INVITE, author) }
}
export const addDestination = (campaign: { id: number }, url: string, author: { id: number }) =>
  create("revision_campaign_destinations", { revision_campaign_id: campaign.id, url, author_id: author.id })

type Options = Parameters<Client["get"]>[1]
/** La fiche ouverte par son adresse : l'empreinte de son entraînement et son jeton d'essai. */
export async function openSheet(client: Client, path = "r1", query = "", options?: Options) {
  const { status, json } = await client.get<RevisionCampaignModel>(`/api/${path}${query}`, options)
  return { status, digest: json.sheet?.notions[0]?.practice?.digest ?? "", attempt: json.revisionAttempt }
}
export const correct = (client: Client, body: object, path = "r1") =>
  client.post<PracticeReply>(`/api/r/${path}/corriger`, { answers: ANSWER, ...body })
export const ask = (client: Client, body: object = {}, options?: Options) =>
  client.post<{ errors?: { phone?: string[] } }>("/api/r/r1/contact", { phone: PHONE, ...body }, options)
