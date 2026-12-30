import { ImportKind } from "@lnclass/domain/catalog/entities/import-kind"
import { describe, expect, it } from "vitest"
import { importStatusLabel } from "#web/screens/catalog/import-status-helper.ts"
import { importDetailLabel, importErrorMessage, importFilesLabel, reportText } from "#web/screens/teams/imports-helper.ts"
import { filesCount, filesRefusal } from "#web/screens/teams/use-import-files.ts"

const message = (code: string, params: Record<string, unknown> = {}) => importErrorMessage({ code, params })
const GENERIC_SCHEMA = "Valeur non conforme au format attendu."
const GENERIC_FORMAT = "Le format du fichier ne correspond pas à ce type d'import (attendu : lnclass.drenas)."
const GENERIC_QUESTION = "Question incomplète : vérifiez ses propositions et la bonne réponse."

describe("motif d'une erreur d'import", () => {
  it.each([
    ["clé inconnue", "schema", { keyword: "schema" }, "Clé inconnue : ce format ne la prévoit pas."],
    ["clé manquante", "schema", { keyword: "required" }, "Clé obligatoire manquante."],
    ["texte attendu", "schema", { keyword: "string" }, "Valeur attendue : un texte."],
    ["liste attendue", "schema", { keyword: "array" }, "Valeur attendue : une liste."],
    ["objet attendu", "schema", { keyword: "object" }, "Valeur attendue : un objet."],
    ["mot-clé sans phrase : jamais le mot brut", "schema", { keyword: "uniqueItems" }, GENERIC_SCHEMA],
    ["sans mot-clé", "schema", {}, GENERIC_SCHEMA],
    [
      "fichier d'un autre type d'import : les deux types nommés",
      "format_mismatch",
      { expected: "lnclass.drenas", received: "lnclass.schools" },
      "Ce fichier est un import « Établissements » (format lnclass.schools), pas un import « DRENA » (format lnclass.drenas) : téléversez-le depuis l'import « Établissements ».",
    ],
    ["format inconnu", "format_mismatch", { expected: "lnclass.drenas", received: "autre.chose" }, GENERIC_FORMAT],
    ["format absent", "format_mismatch", { expected: "lnclass.drenas" }, GENERIC_FORMAT],
    ["code sans valeur", "blank", {}, "Valeur obligatoire manquante."],
    ["code et ses valeurs", "too_many_roots", { max: 500, count: 501 }, "Le fichier contient 501 éléments ; 500 au plus."],
    [
      "règle d'une question",
      "question_structure",
      { rule: "blank_marker" },
      "Écrivez ___ (trois tirets bas) une seule fois dans l'énoncé, là où l'élève répond.",
    ],
    ["règle sans phrase", "question_structure", { rule: "inconnue" }, GENERIC_QUESTION],
    ["code sans texte", "tout_neuf", {}, "Tout Neuf"],
    [
      "motif sans ses valeurs : la page s'affiche",
      "format_retired",
      {},
      "Ce format de fichier est retiré : utilisez la version %{expected} du format (voir l'aide de l'import).",
    ],
  ])("%s", (_, code, params, expected) => {
    expect(message(code, params)).toBe(expected)
  })
})

describe("libellés d'un rapport", () => {
  it("nomme l'envoi par son premier fichier", () => {
    expect(importFilesLabel({ filename: null, fileCount: 0 })).toBe("Voir le rapport")
    expect(importFilesLabel({ filename: "limites.json", fileCount: 1 })).toBe("limites.json")
    expect(importFilesLabel({ filename: "limites.json", fileCount: 2 })).toBe("limites.json et 1 autre fichier")
    expect(importFilesLabel({ filename: "limites.json", fileCount: 10 })).toBe("limites.json et 9 autres fichiers")
  })

  it("prend les mots du type du rapport, sinon ceux des imports", () => {
    expect(importStatusLabel({ kind: "schools", status: "importing" })).toBe("Import en cours")
    expect(importStatusLabel({ kind: "classrooms", status: "importing" })).toBe("Génération en cours")
    expect(reportText("schools", "counters.skipped")).toBe("Ignorés (doublons)")
    for (const kind of ImportKind.CODE_REGENERATIONS) expect(reportText(kind, "counters.skipped")).toBe("Déjà changés")
  })

  it("un détail sans texte se lit en mots", () => {
    expect(importDetailLabel("classrooms_created")).toBe("Classes générées")
    expect(importDetailLabel("levels_skipped")).toBe("Levels skipped")
  })
})

describe("sélection de fichiers", () => {
  const limits = { maxFiles: 2, maxTotalBytes: 3 * 1024 * 1024, maxFileBytes: 2 * 1024 * 1024 }
  const file = (name: string, kilobytes: number) => ({ name, size: kilobytes * 1024 })
  const [small, large] = [file("a.json", 10), file("gros.json", 2049)]

  it.each([
    ["rien", [], ""],
    ["un fichier minuscule compte pour 1 Ko", [{ name: "a.json", size: 3 }], "1 fichier · 1 Ko"],
    ["deux fichiers", [small, file("b.JSON", 330)], "2 fichiers · 340 Ko"],
    ["au-delà de 1 Mo, une décimale et la virgule", [file("a.json", 1536)], "1 fichier · 1,5 Mo"],
  ])("compte : %s", (_, files, expected) => {
    expect(filesCount(files)).toBe(expected)
    expect(filesRefusal(files, limits)).toBeNull()
  })

  // Chaque sélection casse aussi les règles suivantes : c'est l'ordre du serveur qui choisit le message.
  it.each([
    ["trop de fichiers", [small, file("b.txt", 1), large], "Vous avez choisi 3 fichiers : 2 au plus."],
    ["pas un .json", [large, file("notes.txt", 2049)], "« notes.txt » n'est pas un fichier .json."],
    ["fichier trop lourd", [large, file("b.json", 1500)], "« gros.json » dépasse 2 Mo."],
    ["total trop lourd", [file("a.json", 1600), file("b.json", 1600)], "Les fichiers font 3,1 Mo au total : 3 Mo au plus."],
  ])("refuse : %s", (_, files, expected) => {
    expect(filesRefusal(files, limits)).toBe(expected)
  })
})
