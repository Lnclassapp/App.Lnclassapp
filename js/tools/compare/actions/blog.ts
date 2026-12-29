import type { Action } from "../lib/compare.ts"

type Options = { role?: Action["role"]; to?: string }
type Fields = Readonly<Record<string, string>>

const save = (name: string, fields: Fields, { role = "team_admin", to }: Options = {}): Action => ({
  name,
  role,
  method: to === undefined ? "POST" : "PATCH",
  path: to === undefined ? "/teams/blog" : `/teams/blog/${to}`,
  form: Object.fromEntries(
    Object.entries(fields).map(([field, value]) => [`article${field.startsWith("image_alts") ? field : `[${field}]`}`, value]),
  ),
})
const transition = (name: string, gesture: "publish" | "archive", article: string, role: Action["role"] = "team_admin"): Action => ({
  name,
  role,
  method: "PATCH",
  path: `/teams/blog/${article}/${gesture}`,
})
const full = {
  title: "Préparer son oral",
  excerpt: "Trois conseils simples pour parler sans lire.",
  body: "<h1>Avant</h1><div>Relis ta fiche, puis <strong>parle</strong> à voix haute.</div>",
  signature: "team",
  cover_public_id: "",
  cover_alt: "",
}

export default [
  save("créer un brouillon", full),
  save("créer, équipe contenus, signé par l'auteur", { ...full, signature: "author" }, { role: "team_content" }),
  save("créer, équipe terrain", full, { role: "team_field" }),
  save("créer, enseignant", full, { role: "teacher" }),
  save("titre seul", { title: "Une idée" }),
  save("titre déjà pris", { ...full, title: "Comprendre ses erreurs" }),
  save("titre absent", { ...full, title: "" }),
  save("titre trop long", { ...full, title: "T".repeat(121) }),
  save("chapeau trop long", { ...full, excerpt: "e".repeat(201) }),
  save("corps trop long", { ...full, body: `<div>${"m".repeat(100_001)}</div>` }),
  save("signature vide", { ...full, signature: "" }),
  save("signature inconnue", { ...full, signature: "autre" }),
  save("couverture inconnue", { ...full, cover_public_id: "imgInconnue111" }),
  save("description de couverture trop longue", { ...full, cover_public_id: "imgCouverture1", cover_alt: "a".repeat(151) }),
  save("script dans le corps", { ...full, body: "<div>Bonjour<script>alert(1)</script><a href='javascript:x'>lien</a></div>" }),
  save("modifier un publié", { ...full, title: "Bien réviser" }, { to: "ArtErreurs1111" }),
  save("modifier un brouillon", full, { to: "ArtBrouiLLon11", role: "team_content" }),
  save("modifier un archivé", full, { to: "ArtArchive1111" }),
  save("vider le chapeau d'un publié", { ...full, excerpt: "" }, { to: "ArtErreurs1111" }),
  save("vider le chapeau d'un brouillon", { ...full, excerpt: "" }, { to: "ArtBrouiLLon11" }),
  save("vider le titre", { ...full, title: "" }, { to: "ArtBrouiLLon11" }),
  save("retirer couverture et images", full, { to: "ArtReviser1111" }),
  save(
    "couverture d'un autre article",
    { ...full, cover_public_id: "imgCouverture1", cover_alt: "Une élève lit" },
    { to: "ArtErreurs1111" },
  ),
  save("modifier un inconnu", full, { to: "ArtInconnu1111" }),
  save("modifier, équipe terrain", full, { to: "ArtBrouiLLon11", role: "team_field" }),
  transition("publier un brouillon", "publish", "ArtBrouiLLon11"),
  transition("republier un archivé", "publish", "ArtArchive1111", "team_content"),
  transition("publier un publié", "publish", "ArtErreurs1111"),
  transition("publier un inconnu", "publish", "ArtInconnu1111"),
  transition("publier, équipe terrain", "publish", "ArtBrouiLLon11", "team_field"),
  transition("archiver un publié", "archive", "ArtReviser1111"),
  transition("archiver un brouillon", "archive", "ArtBrouiLLon11"),
  transition("archiver un archivé", "archive", "ArtArchive1111"),
  transition("archiver un inconnu", "archive", "ArtInconnu1111"),
] satisfies readonly Action[]
