import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import routes from "#server/api/school-admin/school-link-shares.routes.ts"
import { school, teacher } from "../../../school/queries/support.ts"
import { events, testApp, withDatabase } from "../../../support/index.ts"
import { direction, expectOwnSchoolOnly } from "./support.ts"

withDatabase()
testApp(routes)

const PATH = "/api/school-admin/school/link-share"

async function setup() {
  const here = await school({ name: "Lycée Moderne de Bouaké" })
  const awa = await teacher({ school: here, first_name: "Awa", last_name: "Koné" })
  const admin = await direction(here)
  const share = async (query = "", body: object = {}) => {
    const { status, json } = await admin.post<{ redirect?: string }>(`${PATH}${query}`, body)
    return { status, url: json.redirect ? new URL(json.redirect) : null }
  }
  const link = `http://localhost/i/${here.direction_invite_token}`
  return { here, awa, admin, share, link }
}
const shares = async () => (await events("class_link_shared")).map(({ properties }) => properties)

describe("POST /school-admin/school/link-share", () => {
  it(
    "un enseignant salué par son prénom, avec le lien de l'établissement ; le partage est enregistré",
    inRollback(async () => {
      const { awa, share, link } = await setup()
      const { status, url } = await share(`?teacher=${awa.public_id}`, { url: "https://evil.example/", text: "piège" })
      expect([status, url?.host]).toEqual([200, "wa.me"])
      const text = url?.searchParams.get("text")
      expect(text).toContain("Awa")
      expect(text).toContain(link)
      expect(text).not.toMatch(/evil|piège|Koné/)
      expect(await shares()).toEqual([{ channel: "whatsapp", kind: "school" }])
    }),
  )

  it(
    "sans enseignant, le message habituel de l'établissement",
    inRollback(async () => {
      const { share, link } = await setup()
      const message = `Bonjour ! Inscrivez-vous sur Lnclass comme enseignant de Lycée Moderne de Bouaké avec ce lien, l'établissement est déjà rempli : ${link}`
      expect((await share()).url?.href).toBe(
        `https://wa.me/?text=${encodeURIComponent(message).replaceAll("'", "%27").replaceAll("!", "%21")}`,
      )
      expect(await shares()).toHaveLength(1)
    }),
  )

  it(
    "un enseignant d'ailleurs, inconnu ou parti : 404, rien n'est enregistré",
    inRollback(async () => {
      const { awa, share } = await setup()
      const other = await teacher({ school: await school(), first_name: "Intruse" })
      await db().deleteFrom("teacher_schools").where("teacher_id", "=", awa.id).execute()
      for (const id of [other.public_id, "inconnu", awa.public_id])
        expect(await share(`?teacher=${id}`), id).toEqual({ status: 404, url: null })
      expect(await share(`?teacher[]=${other.public_id}`), "une liste").toEqual({ status: 404, url: null })
      expect(await shares()).toEqual([])
    }),
  )

  it(
    "droits",
    inRollback(() => expectOwnSchoolOnly(`POST ${PATH}`)),
  )
})
