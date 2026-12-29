import type { Action } from "../lib/compare.ts"

const PALMIERS = "/teams/schools/EcoPaLmiers111"
const LAGUNE = "/teams/schools/EcoLagune11111"
const PORT = "/teams/schools/EcoPort1111111"
const UNKNOWN = "/teams/schools/EcoInconnu1111"
const FLAMBOYANTS = "/teams/schools/EcoFLamboya111"
const LATE = "/teams/follow-ups/ReLanceTard111"
const DONE = "/teams/follow-ups/ReLanceFaite11"
const LOST = "/teams/follow-ups/ReLanceinconnu"
const COMING = "/teams/follow-ups/ReLanceVenir11"

const schedule = (name: string, changes: Readonly<Record<string, string>>, path = PALMIERS): Action => ({
  name,
  role: "team_field",
  method: "POST",
  path: `${path}/follow-ups`,
  form: Object.fromEntries(
    Object.entries({ due_on: "2026-12-19", assignee_public_id: "Moussa11111111", reason: "Rappeler le proviseur", ...changes }).map(
      ([field, value]) => [`follow_up[${field}]`, value],
    ),
  ),
})
const complete = (name: string, path: string, form = {}): Action => ({
  name,
  role: "team_field",
  method: "PATCH",
  path: `${path}/completion`,
  form,
})
const reassign = (name: string, assignee: string, path = LATE): Action => ({
  name,
  role: "team_admin",
  method: "PATCH",
  path: `${path}/assignee`,
  form: { "follow_up[assignee_public_id]": assignee },
})
const ask = (name: string, path: string, role: Action["role"] = "team_field"): Action => ({ name, role, method: "POST", path, form: {} })

export default [
  schedule("créer une relance", {}),
  schedule("créer pour une collègue", { assignee_public_id: "Aya11111111111" }),
  { ...schedule("créer, administratrice", {}), role: "team_admin" },
  { ...schedule("créer, équipe contenus", {}), role: "team_content" },
  schedule("créer, école en brouillon", {}, LAGUNE),
  schedule("créer, école fermée", {}, PORT),
  schedule("créer, école inconnue", {}, UNKNOWN),
  schedule("motif absent", { reason: "   " }),
  schedule("motif de 200 caractères", { reason: "m".repeat(200) }),
  schedule("motif trop long", { reason: "m".repeat(201) }),
  schedule("motif avec des balises", { reason: "<b>Rappeler</b> & relancer" }),
  schedule("date absente", { due_on: "" }),
  schedule("date illisible", { due_on: "demain" }),
  schedule("date impossible", { due_on: "2026-02-30" }),
  schedule("date passée", { due_on: "2026-12-01" }),
  schedule("date du jour", { due_on: "2026-12-16" }),
  schedule("date lointaine", { due_on: "2030-01-01" }),
  schedule("destinataire absent", { assignee_public_id: "" }),
  schedule("destinataire hors équipe", { assignee_public_id: "Koffi111111111" }),
  schedule("destinataire de l'équipe contenus", { assignee_public_id: "Fanta111111111" }),
  schedule("destinataire au compte inachevé", { assignee_public_id: "ines1111111111" }),
  schedule("tout est vide", { due_on: "", assignee_public_id: "", reason: "" }),

  complete("marquer faite", LATE),
  complete("marquer faite celle d'une collègue", COMING),
  complete("marquer faite une seconde fois", DONE),
  complete("marquer faite une inconnue", LOST),
  complete("marquer faite depuis l'onglet « À relancer »", LATE, { tab: "signals" }),
  { ...complete("marquer faite, équipe contenus", LATE), role: "team_content" },

  reassign("réattribuer", "Aya11111111111"),
  reassign("réattribuer à la même personne", "Moussa11111111"),
  { ...reassign("réattribuer, responsable de l'école", "Aya11111111111"), role: "team_field" },
  { ...reassign("réattribuer sans être responsable", "Moussa11111111", COMING), role: "team_field" },
  { ...reassign("réattribuer, équipe contenus", "Aya11111111111"), role: "team_content" },
  reassign("réattribuer à personne", ""),
  reassign("réattribuer hors de l'équipe", "Koffi111111111"),
  reassign("réattribuer à l'équipe contenus", "Fanta111111111"),
  reassign("réattribuer une relance faite", "Aya11111111111", DONE),
  reassign("réattribuer une relance inconnue", "Aya11111111111", LOST),

  ask("préparer un appel, fiche déjà prête", `${PALMIERS}/briefing`),
  ask("préparer un appel", `${FLAMBOYANTS}/briefing`),
  ask("préparer un appel, école fermée", `${PORT}/briefing`),
  ask("préparer un appel, école inconnue", `${UNKNOWN}/briefing`),
  ask("préparer un appel, équipe contenus", `${PALMIERS}/briefing`, "team_content"),
  ask("dictée sans enregistrement", `${PALMIERS}/dictation`),
  ask("dictée sans enregistrement, école inconnue", `${UNKNOWN}/dictation`),
  { ...ask("dictée sans fichier", `${PALMIERS}/dictation`), form: { audio: "pas un fichier" } },
  ask("rédiger un message", `${LATE}/whatsapp-draft`),
  ask("rédiger un message, autre école", `${COMING}/whatsapp-draft`),
  ask("rédiger un message, relance faite", `${DONE}/whatsapp-draft`),
  ask("rédiger un message, relance inconnue", `${LOST}/whatsapp-draft`),
  ask("rédiger un message, équipe contenus", `${LATE}/whatsapp-draft`, "team_content"),

  // Saisies forgées : espaces, formes de date, autres rôles.
  schedule("motif entouré d'espaces", { reason: `  ${"m".repeat(200)}  ` }),
  schedule("motif sur plusieurs lignes", { reason: "Rappeler\r\nle proviseur" }),
  schedule("motif fait d'espaces insécables", { reason: "\u00a0" }),
  schedule("date entourée d'espaces", { due_on: " 2026-12-19 " }),
  schedule("date en semaine ISO", { due_on: "2026-W52-6" }),
  schedule("date sans tirets", { due_on: "20261219" }),
  schedule("date suivie d'une heure", { due_on: "2026-12-19T10:00" }),
  schedule("date à la française", { due_on: "19/12/2026" }),
  schedule("destinataire fait d'espaces", { assignee_public_id: "   " }),
  schedule("destinataire entouré d'espaces", { assignee_public_id: " Aya11111111111 " }),
  { ...schedule("relance, rien d'envoyé", {}), form: {} },
  { ...schedule("relance, enseignante", {}), role: "teacher" },
  { ...schedule("relance, sans connexion", {}), role: "visitor" },
  { ...complete("marquer faite, administratrice", LATE), role: "team_admin" },
  { ...complete("marquer faite, élève", LATE), role: "student" },
  complete("marquer faite depuis un onglet inconnu", LATE, { tab: "zz" }),
  { ...complete("marquer faite depuis « Sans destinataire »", LATE, { tab: "orphans" }), role: "team_admin" },
  reassign("réattribuer à des espaces", "   "),
  { ...reassign("réattribuer, rien d'envoyé", ""), form: {} },
  ask("préparer un appel, administratrice", `${FLAMBOYANTS}/briefing`, "team_admin"),
  ask("préparer un appel, sans connexion", `${FLAMBOYANTS}/briefing`, "visitor"),
  ask("rédiger un message, administratrice", `${LATE}/whatsapp-draft`, "team_admin"),
  ask("rédiger un message, élève", `${LATE}/whatsapp-draft`, "student"),
] satisfies readonly Action[]
