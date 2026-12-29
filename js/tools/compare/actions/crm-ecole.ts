import type { Action } from "../lib/compare.ts"

const PALMIERS = "/teams/schools/EcoPaLmiers111"
const FLAMBOYANTS = "/teams/schools/EcoFLamboya111"
const LAGUNE = "/teams/schools/EcoLagune11111"
const PORT = "/teams/schools/EcoPort1111111"
const UNKNOWN = "/teams/schools/EcoInconnu1111"

const fields = (scope: string, values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(values).map(([field, value]) => [`${scope}[${field}]`, value]))

const stage = (name: string, values: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "PATCH",
  path: `${path}/stage`,
  form: fields("stage", { lost_reason: "", ...values }),
})
const owner = (name: string, id: string, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "PATCH",
  path: `${path}/owner`,
  form: fields("owner", { owner_public_id: id }),
})
const contact = (name: string, changes: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "POST",
  path: `${path}/contacts`,
  form: fields("contact", { full_name: "Mme Brou", position: "censor", phone: "0700000099", note: "", ...changes }),
})
const remove = (name: string, id: string, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "DELETE",
  path: `${path}/contacts/${id}`,
  form: {},
})
const exchange = (name: string, changes: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "POST",
  path: `${path}/interactions`,
  form: fields("interaction", {
    source: "manual",
    kind: "call",
    outcome: "positive",
    occurred_at: "2026-12-16T09:00",
    contact_public_id: "",
    contact_name: "",
    next_step: "",
    note: "",
    create_follow_up: "0",
    follow_up_due_on: "2026-12-19",
    ...changes,
  }),
})
const report = (name: string, path = PALMIERS, role: Action["role"] = "team_field"): Action => ({
  name,
  role,
  method: "POST",
  path: `${path}/pedagogy-reports`,
  form: {},
})

export default [
  stage("passer à « Démo faite »", { stage: "demo_done" }),
  stage("garder la même étape", { stage: "subscribed" }),
  stage("perdue avec un motif", { stage: "lost", lost_reason: "price" }),
  stage("perdue sans motif", { stage: "lost" }),
  stage("perdue, motif inconnu", { stage: "lost", lost_reason: "autre chose" }),
  stage("motif sur une étape qui n'est pas perdue", { stage: "prospect", lost_reason: "price" }),
  stage("étape calculée refusée", { stage: "active" }),
  stage("étape inconnue", { stage: "gagnee" }),
  stage("étape absente", { stage: "" }),
  stage("première étape d'une école jamais suivie", { stage: "demo_done" }, LAGUNE),
  stage("reprendre une école perdue", { stage: "prospect" }, PORT),
  stage("étape, école inconnue", { stage: "prospect" }, UNKNOWN),
  { ...stage("étape, équipe contenus", { stage: "prospect" }), role: "team_content" },

  owner("nommer une responsable", "Aya11111111111"),
  owner("garder le même responsable", "Moussa11111111"),
  owner("retirer le responsable", ""),
  owner("nommer quelqu'un des contenus", "Fanta111111111"),
  owner("nommer hors de l'équipe", "Koffi111111111"),
  owner("premier responsable d'une école jamais suivie", "Moussa11111111", LAGUNE),
  owner("responsable, école inconnue", "Aya11111111111", UNKNOWN),
  { ...owner("responsable, équipe contenus", "Aya11111111111"), role: "team_content" },

  contact("ajouter un contact", {}),
  contact("ajouter avec une note", { note: "Joignable <b>le matin</b>" }),
  contact("ajouter sans numéro", { phone: "" }),
  contact("numéro avec des espaces et l'indicatif", { phone: "+225 07 00 00 00 99" }),
  contact("numéro refusé", { phone: "12345" }),
  contact("numéro déjà connu", { phone: "0700000041" }),
  contact("nom absent", { full_name: " " }),
  contact("nom de 80 caractères", { full_name: "n".repeat(80) }),
  contact("nom trop long", { full_name: "n".repeat(81) }),
  contact("fonction absente", { position: "" }),
  contact("fonction inconnue", { position: "cuisinier" }),
  contact("note trop longue", { note: "n".repeat(501) }),
  contact("plusieurs refus", { full_name: "", position: "", phone: "12", note: "n".repeat(501) }),
  contact("ajouter, école fermée", {}, PORT),
  contact("ajouter, école inconnue", {}, UNKNOWN),
  { ...contact("ajouter, équipe contenus", {}), role: "team_content" },
  remove("retirer un contact", "ContactAdjoua1"),
  remove("retirer une seconde fois", "ContactAncien1"),
  remove("retirer le contact d'une autre école", "ContactAdjoua1", FLAMBOYANTS),
  remove("retirer un contact inconnu", "ContactRien111"),
  { ...remove("retirer, équipe contenus", "ContactAdjoua1"), role: "team_content" },

  exchange("noter un échange", {}),
  exchange("noter tout, avec une relance", {
    kind: "visit",
    outcome: "neutral",
    contact_public_id: "ContactAdjoua1",
    next_step: "Envoyer le devis",
    note: "Le proviseur <b>hésite</b>.\nIl attend le conseil.",
    create_follow_up: "1",
  }),
  exchange("relance sans suite prévue", { create_follow_up: "1" }),
  exchange("relance sans date", { create_follow_up: "1", follow_up_due_on: "" }),
  exchange("relance, date illisible", { create_follow_up: "1", follow_up_due_on: "demain" }),
  exchange("relance, date passée", { create_follow_up: "1", follow_up_due_on: "2026-12-01" }),
  exchange("date de relance illisible, sans relance", { follow_up_due_on: "demain" }),
  exchange("interlocuteur en texte libre, dictée", { contact_name: "M. Zadi", source: "dictation" }),
  exchange("contact et texte libre", { contact_public_id: "ContactAdjoua1", contact_name: "M. Zadi" }),
  exchange("contact archivé", { contact_public_id: "ContactAncien1" }),
  exchange("contact d'une autre école", { contact_public_id: "ContactAdjoua1" }, FLAMBOYANTS),
  exchange("contact inconnu", { contact_public_id: "ContactRien111" }),
  exchange("sans date : maintenant", { occurred_at: "" }),
  exchange("date illisible", { occurred_at: "hier soir" }),
  exchange("30 février", { occurred_at: "2026-02-30T10:00" }),
  exchange("mois impossible", { occurred_at: "2026-13-01T10:00" }),
  exchange("date future", { occurred_at: "2026-12-18T10:00" }),
  exchange("date de plus d'un an", { occurred_at: "2025-12-01T10:00" }),
  exchange("type et résultat absents", { kind: "", outcome: "" }),
  exchange("type et résultat inconnus", { kind: "fax", outcome: "bof" }),
  exchange("textes trop longs", { contact_name: "c".repeat(81), next_step: "s".repeat(201), note: "n".repeat(2001) }),
  exchange("textes à la limite", { contact_name: "c".repeat(80), next_step: "s".repeat(200), note: "n".repeat(2000) }),
  exchange("noter, école fermée", {}, PORT),
  exchange("noter, école inconnue", {}, UNKNOWN),
  { ...exchange("noter, équipe contenus", {}), role: "team_content" },
  { ...exchange("rien d'envoyé", {}), form: {} },

  report("demander un rapport"),
  report("rapport, école sans activité", FLAMBOYANTS),
  report("rapport, école fermée", PORT),
  report("rapport, école inconnue", UNKNOWN),
  report("rapport, équipe contenus", PALMIERS, "team_content"),
] satisfies readonly Action[]
