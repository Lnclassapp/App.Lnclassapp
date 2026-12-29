import type { PrepareSheetHeading } from "#contracts/catalog/prepare-sheets.ts"
import type { SheetKind } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"

const t = scope(courses, "catalog.courses.sheets")

type Course = Pick<PrepareSheetHeading, "courseName" | "sheet">

export const kindOf = ({ kind }: PrepareSheetHeading["sheet"]): SheetKind => (kind === "subject" ? "devoirs" : "interros")

/** Le titre de l'onglet : « Prépare interros n°1 · Thalès ». */
export const sheetTitle = (kind: SheetKind, number: number, course: string): string =>
  t(".page_title", { title: t(`.numbered_title.${kind}`, { number }), course })
export const prepareSheetTitle = ({ courseName, sheet }: Course): string => sheetTitle(kindOf(sheet), sheet.number, courseName)

/** `catalog/prepare_sheets/_sheet` : le cartouche d'une feuille de la leçon, le même à lire et à remplir. */
export function sheetFrame({ courseName, materialName, levelName, sheet }: PrepareSheetHeading) {
  const { domId, kind, number, title, total } = sheet
  return {
    kind: kindOf(sheet),
    number,
    material: materialName ?? "",
    headerLeft: t(".brand_line", { course: courseName }),
    headerRight: t(kind === "subject" ? ".subject_position" : ".notion_position", { level: levelName, number, total }),
    title: kind === "lesson_wide" ? t("catalog.courses.show.lesson_wide_title") : title,
    sheetId: domId,
  }
}
