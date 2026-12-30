import { describe, expect, it } from "vitest"
import { AnnouncementBody } from "#contracts/communication/authored-messages.ts"
import { SchoolJoinBody } from "#contracts/identity/pending-school-joins.ts"
import { ReferralShareBody } from "#contracts/identity/referral-shares.ts"
import { CurrentSchoolBody } from "#contracts/school/current-schools.ts"
import { ArticleBody } from "#contracts/teams/articles.ts"
import { CardBatchBody } from "#contracts/teams/billing/card-batches.ts"
import { CardCancellationBody } from "#contracts/teams/billing/card-cancellations.ts"
import { RelayPointBody } from "#contracts/teams/billing/relay-points.ts"
import { RemittanceBody } from "#contracts/teams/billing/remittances.ts"
import { CodeRegenerationBody } from "#contracts/teams/code-regenerations.ts"
import { CourseBody } from "#contracts/teams/courses.ts"
import { DrenaBody } from "#contracts/teams/drenas.ts"
import { RevisionCampaignBody, RevisionCampaignPathBody } from "#contracts/teams/revision-campaigns.ts"
import { SchoolClassroomBody } from "#contracts/teams/school-classrooms.ts"
import { SchoolHolidayBody } from "#contracts/teams/school-holidays.ts"
import { SchoolBody } from "#contracts/teams/schools.ts"

/** params.expect et permit de Rails : une valeur d'une autre forme est ignorée, le reste de la saisie est gardé. */
const FORGED = [["liste"], { objet: "x" }, 12]

describe("une liste, un objet ou un nombre à la place d'un texte est ignoré ; seul, il répond 400", () => {
  it.each([
    ["école", SchoolBody, "sigle", "name"],
    ["classe", SchoolClassroomBody, "series_slug", "name"],
    ["DRENA", DrenaBody, "name", null],
    ["congé", SchoolHolidayBody, "ends_on", "label"],
    ["leçon", CourseBody, "subtitle", "name"],
    ["campagne", RevisionCampaignBody, "whatsapp_url", "notion"],
    ["article", ArticleBody, "excerpt", "title"],
    ["lot de cartes", CardBatchBody, "unit_price_xof", "quantity"],
    ["point relais", RelayPointBody, "phone", "name"],
    ["remise", RemittanceBody, "reference", "amount_xof"],
  ] as const)("%s", (_title, schema, field, kept) => {
    for (const forged of FORGED) {
      expect(schema.safeParse({ [field]: forged }).success).toBe(false)
      if (kept) expect(schema.parse({ [field]: forged, [kept]: "gardé" })).toEqual({ [kept]: "gardé" })
    }
  })
})

describe("sans champ obligatoire : la valeur forgée compte comme absente", () => {
  it.each([
    ["annonce", AnnouncementBody, "title"],
    ["carte à annuler", CardCancellationBody, "serial"],
    ["codes à refaire", CodeRegenerationBody, "target"],
    ["école rejointe", SchoolJoinBody, "school_public_id"],
    ["parrainage", ReferralShareBody, "channel"],
    ["école courante", CurrentSchoolBody, "school_public_id"],
  ] as const)("%s", (_title, schema, field) => {
    for (const forged of FORGED) expect(schema.parse({ [field]: forged })).toEqual({})
  })
})

it("le chemin court d'une campagne se lit brut : une liste n'est pas vide, elle est refusée comme invalide", () => {
  expect(RevisionCampaignPathBody.parse({ short_path: ["x"] })).toEqual({ short_path: "[]" })
})
