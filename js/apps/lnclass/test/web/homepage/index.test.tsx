import { statSync } from "node:fs"
import { describe, expect, it } from "vitest"
import type { HomepageModel } from "#contracts/homepage/homepage.ts"
import { Homepage } from "#web/screens/homepage/index.tsx"
import { page } from "../public-support.tsx"

const SUBJECTS = ["Mathématiques", "Physique-Chimie", "SVT", "Français", "Histoire-Géographie", "EDHC", "Philosophie"]
const show = (model: Partial<HomepageModel> = {}) => page(<Homepage materials={[]} schoolSpace={false} {...model} />)

describe("l'accueil public", () => {
  it("CA-A1 : la photo, le titre et sa vague jaune, le macaron, les deux entrées", async () => {
    const home = await show()
    expect(home.texts("title")).toEqual(["Accueil · Lnclass"])
    expect(home.texts("h1.font-extrabold")).toEqual(["Tu comprendsAvec Lnclass, tu comprends chap chap !"])
    expect(home.count("h1 svg[aria-hidden=true].text-gold path")).toBe(1)
    expect(home.texts("[role=note][aria-label='Je prépare mes interros et devoirs à la maison.'] span.text-ink")).toEqual([
      "interros",
      "et devoirs",
    ])
    expect(home.count("[role=note] svg[aria-hidden=true] path")).toBe(1)
    expect(home.links("main a.ui-button-lg.w-full")).toEqual([
      ["Je suis élève", "/student"],
      ["Enseignant(e)", "/teacher"],
    ])
    expect(home.attributes("main a.ui-button-lg", "id")).toEqual(["role-entry-student-entry", "role-entry-teacher-entry"])
    expect(home.texts("main h1 + p")).toEqual([
      "Révise l'essentiel du cours, fais tes exercices avec la correction et prépare tes interros avec tes enseignants.",
    ])
  })

  it("CA-A3, TR-03 : un seul écran, sans en-tête, ni pied, ni section, ni fenêtre, ni « Se connecter », ni prix", async () => {
    const home = await show()
    expect(home.count("header, footer, nav, section, dialog, a[href^='#'], a[href='/login'], a[href='/student-signup']")).toBe(0)
    expect(home.html).not.toMatch(/FCFA|Inscrire mon établissement|Commencer|Rejoindre ma classe|essentielle|et plus encore/i)
  })

  it("RH-04 : une photo WebP de moins de 100 Ko, avec ses dimensions et son texte", async () => {
    const home = await show()
    const img = "main img[width='795'][height='1006'][fetchpriority=high]"
    expect(home.attributes(img, "src")).toEqual(["/images/homepage/students.webp?v=test"])
    expect(home.attributes(img, "alt")).toEqual(["Deux élèves font leurs exercices, chacun avec son téléphone posé sur la table"])
    expect(home.count("img")).toBe(1)
    const root = new URL("../../../../../../", import.meta.url)
    expect(statSync(new URL("app/assets/images/homepage/students.webp", root)).size).toBeLessThanOrEqual(100 * 1024)
  })

  it("RH-05, CC-22 : sans cours publié, les sept matières, à la teinte de leur catégorie, sans lien", async () => {
    const home = await show()
    expect(home.texts("#matieres.hidden.lg\\:flex > span")).toEqual(SUBJECTS)
    const tints = home.attributes("#matieres > span", "class").map((name) => /bg-[\w/-]+/.exec(name ?? "")?.[0])
    expect(tints).toEqual([...Array(3).fill("bg-brand-soft"), ...Array(4).fill("bg-gold/20")])
    expect(home.count("#matieres a")).toBe(0)
  })

  it("CC-22 : chaque matière publiée mène à sa page", async () => {
    const home = await show({ materials: [{ slug: "mathematiques", name: "Mathématiques", category: "science" }] })
    expect(home.links("#matieres a")).toEqual([["Mathématiques", "/matieres/mathematiques"]])
    expect(home.count("#matieres > span")).toBe(0)
  })

  it("CA-A2 : « Espace établissement » seulement avec le drapeau, en vouvoyant, avec les deux portes", async () => {
    expect((await show()).html).not.toMatch(/Espace établissement|school-staff-signup/i)
    const home = await show({ schoolSpace: true })
    expect(home.texts("button[aria-haspopup=dialog][aria-controls=role-modal-school-entry]")).toEqual(["Espace établissement"])
    expect(home.links("dialog#role-modal-school-entry a")).toEqual([
      ["Se connecter", "/login"],
      ["Créer un compte d'établissement", "/school-staff-signup"],
    ])
    expect(home.texts("dialog#role-modal-school-entry").join()).not.toMatch(/\b(tu|tes|ton|toi)\b/i)
  })
})
