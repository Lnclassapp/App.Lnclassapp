import type { Action } from "../lib/compare.ts"

type Fields = Readonly<Record<string, string | readonly string[]>>
type Options = { role?: Action["role"]; commit?: string; to?: string }

/** Rails lit « announcement[…] » et « commit » à côté ; Node lit les mêmes noms, à plat. */
const send = (name: string, fields: Fields, { role = "teacher", commit = "publish", to }: Options = {}): Action => ({
  name,
  role,
  method: to === undefined ? "POST" : "PATCH",
  path: to === undefined ? "/announcements" : `/announcements/${to}`,
  form: {
    ...Object.fromEntries(
      Object.entries(fields).map(([field, value]) => [`announcement[${field}]${Array.isArray(value) ? "[]" : ""}`, value]),
    ),
    commit,
  },
  json: { ...fields, commit },
})
const archive = (name: string, role: Action["role"], message: string): Action => ({
  name,
  role,
  method: "POST",
  path: `/announcements/${message}/archive`,
})
const motive = (name: string, slug: string, automatic: string, role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method: "PATCH",
  path: `/teams/notifications/motives/${slug}`,
  form: { automatic },
})
const rename = (name: string, drawing: string, to: string, role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method: "PATCH",
  path: `/teams/announcement-illustrations/${drawing}`,
  form: { "illustration[name]": to },
})
const retire = (name: string, drawing: string, role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method: "POST",
  path: `/teams/announcement-illustrations/${drawing}/retirement`,
})

const PALMIERS = { scope: "school", school_public_id: "EcoPaLmiers111" }
const forClass: Fields = {
  title: "Contrôle jeudi",
  body: "Révisez la fiche.",
  audience: "classrooms",
  ...PALMIERS,
  theme: "corail",
  illustration: "exam",
  published_at: "",
  classroom_public_ids: ["C3e11111111111"],
}
const { classroom_public_ids: _classes, ...withoutClass } = forClass
const forSchool: Fields = { ...withoutClass, audience: "students" }
const national: Fields = {
  title: "Rentrée numérique",
  body: "Vos fiches vous attendent.",
  audience: "all",
  scope: "national",
  school_public_id: "",
  theme: "mangue",
  illustration: "celebration",
  published_at: "",
  push_requested: "0",
}
const direction = { role: "school_head" } as const
const team = { role: "team_admin" } as const

export default [
  send("publier pour une classe", forClass),
  send("publier pour deux classes", { ...forClass, classroom_public_ids: ["", "C3e11111111111", "C3e21111111111"] }),
  send("brouillon pour une classe", forClass, { commit: "draft" }),
  send("programmer", { ...forClass, published_at: "2026-12-20T08:00" }),
  send("sans titre", { ...forClass, title: "" }),
  send("titre trop long", { ...forClass, title: "T".repeat(61) }),
  send("sans texte", { ...forClass, body: "" }),
  send("texte trop long", { ...forClass, body: "m".repeat(141) }),
  send("onze mots", { ...forClass, body: "un deux trois quatre cinq six sept huit neuf dix onze" }),
  send("thème inconnu", { ...forClass, theme: "violet" }),
  send("illustration absente", { ...forClass, illustration: "" }),
  send("illustration inconnue", { ...forClass, illustration: "licorne" }),
  send("dessin de l'équipe", { ...forClass, illustration: "DessinLivre111" }),
  send("dessin retiré", { ...forClass, illustration: "DessinRetire11" }),
  send("date passée", { ...forClass, published_at: "2026-12-01T08:00" }),
  send("date illisible", { ...forClass, published_at: "bientôt" }),
  send("tout manque", { ...PALMIERS, audience: "classrooms", title: "", body: "", illustration: "", theme: "" }),
  send("aucune classe cochée", { ...forClass, classroom_public_ids: [""] }),
  send("classe d'un autre", { ...forClass, classroom_public_ids: ["C3eA1111111111"] }),
  send("classe archivée", { ...forClass, classroom_public_ids: ["C3e9Arch111111"] }),
  send("tous les élèves, par un enseignant", forSchool),
  send("notification demandée par un enseignant", { ...forClass, push_requested: "1" }),
  send("un élève publie", forClass, { role: "student" }),
  send("direction, pour ses élèves", forSchool, direction),
  send("direction, pour ses enseignants", { ...forSchool, audience: "teachers" }, direction),
  send("direction, pour tous", { ...forSchool, audience: "all" }, direction),
  send("direction, autre établissement", { ...forSchool, school_public_id: "EcoFLamboya111" }, direction),
  send("direction, tout le pays", { ...forSchool, scope: "national", school_public_id: "" }, direction),
  send("équipe, tout le pays", national, team),
  send("équipe, avec notification", { ...national, audience: "students", push_requested: "1" }, team),
  send("équipe, notification aux enseignants", { ...national, audience: "teachers", push_requested: "1" }, team),
  send("équipe, un établissement", { ...national, audience: "students", ...PALMIERS }, team),
  send("équipe, établissement inconnu", { ...national, scope: "school", school_public_id: "EcoInconnu1111" }, team),
  send("équipe, des classes", { ...national, audience: "classrooms" }, team),
  send("équipe, quatrième annonce, contenus", national, { role: "team_content" }),
  send("modifier son annonce", { ...forClass, title: "Interro jeudi" }, { to: "MsgCLasses1111" }),
  send("modifier sans titre", { ...forClass, title: "" }, { to: "MsgCLasses1111" }),
  send("modifier l'annonce d'un autre", forClass, { to: "MsgELeves11111" }),
  send("modifier une annonce retirée", forClass, { to: "MsgRetire11111" }),
  send("modifier une annonce inconnue", forClass, { to: "MsgInconnu1111" }),
  send("modifier une publiée", { ...national, audience: "students", illustration: "DessinLivre111" }, { ...team, to: "MsgELeves11111" }),
  send("publier son brouillon", { ...national, audience: "students" }, { ...team, to: "MsgBrouiLLon11" }),
  send("garder son brouillon", { ...national, audience: "students" }, { ...team, to: "MsgBrouiLLon11", commit: "draft" }),
  send("reprogrammer", { ...national, published_at: "2026-12-21T09:00" }, { ...team, to: "MsgProgramme11" }),
  send("modifier une archivée", national, { ...team, to: "MsgArchive1111" }),
  send("l'équipe modifie celle d'un enseignant", forClass, { ...team, to: "MsgCLasses1111" }),
  archive("retirer son annonce", "teacher", "MsgCLasses1111"),
  archive("archiver une annonce retirée", "teacher", "MsgRetire11111"),
  archive("archiver celle d'un autre", "teacher", "MsgELeves11111"),
  archive("archiver une programmée", "team_admin", "MsgProgramme11"),
  archive("archiver un brouillon", "team_admin", "MsgBrouiLLon11"),
  archive("archiver une archivée", "team_admin", "MsgArchive1111"),
  archive("archiver une inconnue", "team_admin", "MsgInconnu1111"),
  motive("cocher un motif", "quiz_prep", "1"),
  motive("décocher un motif", "inactive", "0"),
  motive("motif jamais automatique", "assignment_due", "1"),
  motive("motif forgé", "inconnu", "1"),
  motive("membre contenus", "quiz_prep", "1", "team_content"),
  rename("renommer un dessin", "DessinLivre111", "Livre de maths"),
  rename("nom vide", "DessinLivre111", ""),
  rename("nom trop long", "DessinLivre111", "N".repeat(31)),
  rename("dessin retiré", "DessinRetire11", "Autre nom"),
  rename("dessin de base", "info", "Autre nom"),
  rename("par un enseignant", "DessinLivre111", "Autre nom", "teacher"),
  retire("retirer un dessin", "DessinLivre111"),
  retire("retirer un dessin déjà retiré", "DessinRetire11"),
  retire("retirer un dessin de base", "info"),
  {
    name: "dessin sans fichier",
    role: "team_admin",
    method: "POST",
    path: "/teams/announcement-illustrations",
    form: { "illustration[name]": "Bus scolaire" },
  },
  {
    name: "dessin sans nom ni fichier",
    role: "team_admin",
    method: "POST",
    path: "/teams/announcement-illustrations",
    form: { "illustration[name]": "" },
  },
] satisfies readonly Action[]
