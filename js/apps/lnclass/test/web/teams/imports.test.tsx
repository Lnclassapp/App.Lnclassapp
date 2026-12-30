import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ImportReportModel, ImportSelectionModel } from "#contracts/teams/imports.ts"
import { EMPTY_SHELL } from "#web/lib/shell.ts"
import { ShellContext } from "#web/lib/shell-context.tsx"
import { Imports } from "#web/screens/teams/imports/index.tsx"
import { NewImport } from "#web/screens/teams/imports/new.tsx"
import { ShowImport } from "#web/screens/teams/imports/show.tsx"
import { report } from "./imports-support.ts"

// Remplacé par vite dans l'application.
vi.stubGlobal("__ASSETS_VERSION__", "test")

const user = { name: "Équipe", role: "team" as const, detail: null, avatarUrl: null, publicId: null, about: null }
const plain = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"')
const render = (screen: ReactNode): string =>
  plain(
    renderToStaticMarkup(
      <ShellContext value={{ shell: { ...EMPTY_SHELL, user }, theme: null, path: "/teams/imports" }}>{screen}</ShellContext>,
    ),
  )
const show = (fields: Partial<ImportReportModel>, regeneration: ImportSelectionModel | null = null) =>
  render(<ShowImport import={report(fields)} regeneration={regeneration} />)
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")
const tag = (html: string, id: string) => html.match(new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`))?.[0] ?? null
/** Le texte d'un élément sans balise à l'intérieur. */
const text = (html: string, id: string) => html.match(new RegExp(`\\bid="${id}"[^>]*>([^<]*)<`))?.[1]
const texts = (html: string, ...expected: string[]) => {
  for (const each of expected) expect(words(html)).toContain(each)
}

describe("liste des imports", () => {
  it("un menu des trois types importables, un filtre par type de rapport, une ligne par rapport", () => {
    const html = render(<Imports kind="schools" imports={[report(), report({ publicId: "r2", kind: "classrooms", filename: null })]} />)
    const menu = [...html.matchAll(/href="(\/teams\/imports\/new[^"]*)"/g)].map(([, href]) => href)
    expect(menu).toEqual(["drenas", "schools", "course_tree"].map((kind) => `/teams/imports/new?kind=${kind}`).sort(byMenu(menu)))
    expect(menu).toHaveLength(3)
    expect(html.match(/<a [^>]*aria-current="page"[^>]*>[^<]*/g)?.filter((link) => link.includes("?kind="))).toEqual([
      expect.stringMatching(/href="\/teams\/imports\?kind=schools".*>Établissements$/),
    ])
    expect(tag(html, "import_rapport1")).not.toBeNull()
    texts(html, "ecoles.json", "Voir le rapport", "Équipe Contenu", "Terminé")
    expect(html).toContain('href="/teams/imports/r2"')
    expect(tag(html, "imports_empty")).toBeNull()
  })

  it("sans rapport, le dit", () => {
    const html = render(<Imports kind={null} imports={[]} />)
    expect(tag(html, "imports_empty")).not.toBeNull()
    texts(html, "Aucun import pour l'instant", "Chaque fichier importé apparaîtra ici avec son bilan.")
  })
})
// L'ordre du menu est celui du domaine ; ici, seule la présence des trois types compte.
const byMenu = (menu: readonly (string | undefined)[]) => (a: string, b: string) => menu.indexOf(a) - menu.indexOf(b)

describe("fenêtre d'envoi", () => {
  const referential = {
    levels: [
      { name: "6ème", series: [] },
      { name: "Terminale", series: ["C", "D"] },
    ],
    materials: [{ name: "Mathématiques", shortname: "Maths" }],
  }

  it("un seul fichier pour les établissements, avec les clés et les slugs des DRENA", () => {
    const html = render(<NewImport kind="schools" referential={null} drenas={[{ slug: "drena-abidjan-1", name: "Abidjan 1" }]} />)
    const input = tag(html, "import_files") ?? ""
    expect(input).toContain('name="import[files][]"')
    expect(input).toContain('accept=".json,application/json"')
    expect(input).toContain('aria-describedby="import_io_hint"')
    expect(input).not.toContain("multiple")
    expect(html).toMatch(/<input type="hidden"[^>]* name="import\[kind\]" value="schools"\/>/)
    expect(text(html, "import_io_hint")).toMatch(/^Un fichier \.json de 20 Mo au plus, avec 5\s000 éléments au plus\.$/)
    expect(tag(html, "import_files_summary")).toBeNull()
    expect(html).toContain("<title>Importer des établissements · Équipe · Lnclass</title>")
    texts(html, "Importer : Établissements", "schoolstatus", "drena-abidjan-1", "Slug de la DRENA (1)", '"format": "lnclass.schools"')
    expect(html).toMatch(/<button[^>]*form="import-upload-form"/)
  })

  it("plusieurs fichiers pour les fiches de cours, avec le résumé de la sélection et l'aide complète", () => {
    const html = render(<NewImport kind="course_tree" referential={referential} drenas={null} />)
    const input = tag(html, "import_files") ?? ""
    expect(input).toContain("multiple")
    expect(input).toContain('aria-describedby="import_io_hint import_files_summary"')
    expect(text(html, "import_io_hint")).toBe(
      "Jusqu'à 50 fichiers .json, 50 Mo au total, 20 Mo au plus par fichier, 500 fiches de cours au plus en tout.",
    )
    expect(tag(html, "import_files_list")).toContain("hidden")
    for (const id of ["exercise-rule", "retired-version", "multiple", "keys", "question-kinds", "levels", "materials"])
      expect(tag(html, `import-help-${id}`), id).not.toBeNull()
    texts(
      html,
      "is_correct",
      "6ème sans série",
      "Terminale C · D",
      "Mathématiques Maths",
      "Texte à trous fill_blank",
      "Travail sur le cahier notebook",
    )
    // Le texte du fichier garde ses doubles barres : \\sqrt en JSON.
    expect(html).toContain(String.raw`$\\sqrt{a \\times b} = \\sqrt{a} \\times \\sqrt{b}$`)
  })

  it("dit quoi créer d'abord quand le référentiel ou les DRENA manquent", () => {
    const tree = render(<NewImport kind="course_tree" referential={{ levels: [], materials: [] }} drenas={null} />)
    texts(tree, "Le référentiel est vide", "Ouvrir le référentiel")
    expect(tree).toContain('href="/teams/levels"')
    const schools = render(<NewImport kind="schools" referential={null} drenas={[]} />)
    texts(schools, "Aucune DRENA pour l'instant", "Ouvrir les DRENA")
    expect(schools).toContain('href="/teams/drenas"')
    texts(render(<NewImport kind="drenas" referential={null} drenas={null} />), "Importer : DRENA", "drena-bouake-1", "lnclass.drenas")
  })
})

describe("rapport d'un import", () => {
  it("terminé : compteurs, détails, bilan de chaque fichier et erreurs", () => {
    const html = show({
      details: { classrooms: 77, levels_skipped: 2 },
      errorCount: 1,
      fileCount: 2,
      finishedAt: "2026-12-26T10:05:00Z",
      importErrors: [{ code: "blank", params: {}, path: "schools[1].name", file: "b.json" }],
      files: [
        { name: "a.json", status: "read", reason: null, imported: 2, skipped: 0, errors: 0 },
        { name: "b.json", status: "rejected", reason: { code: "json_invalid", params: {} }, imported: null, skipped: null, errors: null },
      ],
    })
    texts(html, "Import : Établissements", "ecoles.json et 1 autre fichier · Équipe Contenu · ", "Fini le ")
    expect(html).toMatch(/<a[^>]*href="\/teams\/imports"[^>]*>(?:(?!<\/a>).)*Imports/)
    const counters = ["imported", "skipped", "errors", "total"].map((name) => text(html, `import_counter_${name}`))
    expect(counters).toEqual(["3", "1", "1", "4"])
    texts(html, "Classes générées : 77", "Levels skipped : 2", "Fichiers (2)", "2 importés · 0 ignoré · 0 en erreur")
    texts(html, "Refusé Le fichier n'est pas un JSON lisible.", "b.json schools[1].name", "Valeur obligatoire manquante.")
    expect(tag(html, "import_skipped_tip")).toBeNull()
  })

  it("en cours : phase et progression ; sans signe de vie, dit bloqué", () => {
    const running = show({ status: "importing", processedCount: 12 })
    texts(running, "Écriture des éléments valides…", "12 éléments vérifiés")
    expect(running).toContain("<progress")
    expect(tag(running, "import_stalled")).toBeNull()
    const stalled = show({ status: "queued", isStalled: true })
    expect(text(stalled, "import_stalled")).toContain("10 minutes")
    expect(stalled).not.toContain("<progress")
  })

  it("rejeté : le motif, et les fichiers quand l'envoi en avait plusieurs", () => {
    const importErrors = [{ code: "json_invalid", params: {}, path: "$", file: null }]
    const one = show({ status: "rejected", importErrors })
    texts(one, "Le fichier a été rejeté en bloc : rien n'a été écrit.", "Le fichier n'est pas un JSON lisible.")
    expect(tag(one, "import_files")).toBeNull()
    expect(tag(one, "import_counter_total")).toBeNull()
    const many = show({ status: "rejected", importErrors, fileCount: 2, files: [] })
    texts(many, "Aucun fichier n'a pu être lu : rien n'a été écrit.")
    expect(tag(many, "import_files")).not.toBeNull()
  })

  it("échoué : sans compteurs pour un import, avec eux pour une régénération", () => {
    const failed = show({ status: "failed" })
    texts(failed, "L'import s'est arrêté sur une erreur imprévue.")
    expect(tag(failed, "import_counter_total")).toBeNull()
    expect(tag(show({ status: "failed", kind: "school_codes", filename: null }), "import_counter_total")).not.toBeNull()
  })

  it("au-delà de 1 000 erreurs, annonce le reste", () => {
    const importErrors = Array.from({ length: 1000 }, (_, index) => ({ code: "blank", params: {}, path: `schools[${index}]`, file: null }))
    texts(show({ importErrors, errorCount: 1001 }), "Et 1 autre élément en erreur, non détaillé.")
    expect(words(show({ importErrors: importErrors.slice(1), errorCount: 999 }))).not.toContain("non détaillé")
  })

  it("une génération des classes porte le nom de son type, sans « Import : »", () => {
    const html = show({ kind: "classrooms", filename: null, fileCount: 0 })
    expect(words(html)).not.toContain("Import :")
    expect(words(html)).not.toContain("Voir le rapport")
    texts(html, "Équipe Contenu · ")
  })

  const everything = { selection: { school_year: null }, scope: { drenaName: null, schoolName: null } }
  const reason = (code: string, path = "$") => [{ code, path, params: {}, file: null }]
  type Case = [string, Partial<ImportReportModel>, string[]]
  it.each<Case>([
    [
      "génération finie",
      {
        kind: "classrooms",
        details: { classrooms_created: 150, skipped_levels: 2 },
        importErrors: reason("write_failed", "Lycée Moderne"),
      },
      ["Établissements dotés", "Sans classe à générer", "Établissements examinés", "Classes générées : 150", "Niveaux sautés"],
    ],
    [
      "génération en cours",
      { kind: "classrooms", status: "importing", processedCount: 400 },
      ["Génération en cours", "400 établissements traités", "Génération des classes en cours…"],
    ],
    ["génération qui cherche", { kind: "classrooms", status: "validating" }, ["Recherche des établissements"]],
    ["génération échouée", { kind: "classrooms", status: "failed" }, ["La génération s'est arrêtée sur une erreur imprévue"]],
    [
      "codes changés",
      { kind: "school_codes", details: { expected_count: 3 } },
      ["Codes changés", "Déjà changés", "Établissements traités", "Attendus au lancement : 3", "Sélection : Tous les établissements"],
    ],
    [
      "liens en cours",
      { kind: "classroom_links", status: "importing", processedCount: 40 },
      ["Régénération des liens des classes", "Régénération en cours", "Changement des liens…", "40 classes traitées", "toutes les années"],
    ],
    ["codes en file", { kind: "school_codes", status: "queued" }, ["La régénération attend son tour."]],
    [
      "codes bloqués",
      { kind: "school_codes", status: "importing", isStalled: true },
      ["semble bloquée", "Relancez-la depuis la liste des établissements", "de nouveau"],
    ],
    [
      "codes échoués",
      { kind: "school_codes", status: "failed", importErrors: reason("forbidden") },
      [
        "La régénération s'est arrêtée avant la fin",
        "Les codes déjà changés le seront de nouveau si vous la relancez",
        "$ Le droit de lancer cette régénération a été retiré à son auteur",
      ],
    ],
    [
      "liens échoués",
      { kind: "classroom_links", status: "failed", importErrors: reason("not_enqueued") },
      ["Les liens déjà changés le seront de nouveau", "Le traitement n'a pas pu être mis en file : rien n'a été changé."],
    ],
  ])("les mots propres au type : %s", (_, fields, expected) => {
    const html = show({ filename: null, fileCount: 0, ...fields }, fields.kind === "classrooms" ? null : everything)
    texts(html, ...expected)
    expect(words(html)).not.toContain("Import en cours")
  })

  it("la sélection survit à une DRENA ou un établissement supprimé", () => {
    const scope = { drenaName: null, schoolName: null }
    const label = (kind: string, selection: Record<string, unknown>) =>
      text(show({ kind, filename: null }, { selection, scope }), "code_regeneration_selection")
    expect(label("school_codes", { drena: "disparue", search: "moderne" })).toBe("Sélection : DRENA supprimée · « moderne »")
    expect(label("classroom_links", { school: "disparu", school_year: null })).toBe(
      "Sélection : Établissement supprimé · toutes les années",
    )
  })

  it("une régénération de masse dit sa sélection et explique « Déjà changés »", () => {
    const scope = { drenaName: "Abidjan 1", schoolName: null }
    const html = show(
      { kind: "classroom_links", filename: null },
      { selection: { drena: "drena-abidjan-1", school_year: "2026-2027" }, scope },
    )
    expect(text(html, "code_regeneration_selection")).toBe("Sélection : DRENA Abidjan 1 · année 2026-2027")
    expect(tag(html, "import_skipped_tip")).not.toBeNull()
    texts(html, "Déjà changés")
  })
})
