import { db, sql } from "@lnclass/db"
import { Figure } from "@lnclass/domain/catalog/entities/figure"
import type { NotionPractice } from "@lnclass/domain/catalog/entities/notion-practice"
import { NotionSheet } from "@lnclass/domain/catalog/entities/notion-sheet"
import { RevisionPreview } from "@lnclass/domain/catalog/entities/revision-preview"
import { CheckPractice } from "@lnclass/domain/catalog/use-cases/check-practice"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import type { SqlBool } from "kysely"

type RevisionNotionFields = { slug: string; name: string; sheet: NotionSheet; figure: Figure | null; status: string }

/** figure : null si la clé citée est absente de la leçon ; status : draft | published (le menu de l'équipe). */
export class RevisionNotion {
  readonly slug: string
  readonly name: string
  readonly sheet: NotionSheet
  readonly figure: Figure | null
  readonly status: string

  constructor({ slug, name, sheet, figure, status }: RevisionNotionFields) {
    this.slug = slug
    this.name = name
    this.sheet = sheet
    this.figure = figure
    this.status = status
  }

  get anchor(): string {
    return `notion-${this.slug}`
  }

  /** L'entraînement tel que la page le montre : sans correction, propositions dans l'ordre d'affichage. */
  get practice(): NotionPractice | null {
    return this.sheet.practice
  }
}

/** courseSlug : le formulaire d'entraînement y revient ; theme : blue | teal | burgundy. */
export type RevisionLesson = {
  courseSlug: string
  name: string
  subtitle: string | null
  material: string
  level: string
  theme: string
  notions: RevisionNotion[]
}
/** « sheet » : au moins une notion à montrer ; cut : la coupe des 50 mots, null sans coupe. */
export type Revision = { kind: "sheet"; sheet: RevisionLesson; cut: RevisionPreview | null } | { kind: "empty"; sheet: null; cut: null }

const EMPTY: Revision = { kind: "empty", sheet: null, cut: null }

/** La « Fiche de révision » d'une leçon : ses notions au gabarit des quatre blocs, ses figures, son thème et la coupe des 50 mots. */
export class RevisionSheetQuery {
  static readonly EMPTY = EMPTY

  /** Un élève ou un enseignant ne lit que les notions publiées ; l'équipe relit aussi les brouillons. Une notion sans fiche (ancien
   * contenu) n'est jamais montrée. La lecture d'un brouillon de leçon est l'affaire de ReadPublishedPolicy. */
  async call({
    courseSlug,
    actor,
    essentialId = null,
  }: {
    courseSlug: string
    actor: Actor | null
    essentialId?: number | null
  }): Promise<Revision> {
    const course = await db()
      .selectFrom("courses")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .where("courses.slug", "=", courseSlug)
      .select([
        "courses.id",
        "courses.name",
        "courses.subtitle",
        "courses.sheet_theme as theme",
        "courses.figures",
        "courses.slug as courseSlug",
        "materials.name as material",
        "levels.name as level",
      ])
      .$narrowType<{ figures: Record<string, unknown>[] }>()
      .executeTakeFirst()
    if (!course) return EMPTY
    const { id, figures, ...lesson } = course
    const notions = await this.notionsOf(id, figures, essentialId, actor?.isTeam ? ["draft", "published"] : ["published"])
    if (notions.length === 0) return EMPTY
    const preview = RevisionPreview.forNotions(notions.map(({ sheet }) => sheet))
    return { kind: "sheet", sheet: { ...lesson, notions }, cut: preview.isCut ? preview : null }
  }

  private async notionsOf(
    courseId: number,
    figures: Record<string, unknown>[],
    essentialId: number | null,
    statuses: string[],
  ): Promise<RevisionNotion[]> {
    const byKey = new Map(figures.map((raw) => [raw.key, Figure.fromRaw(raw)]))
    let scope = db()
      .selectFrom("essentials")
      .where("course_id", "=", courseId)
      .where("status", "in", statuses)
      .where(sql<SqlBool>`sheet <> '{}'::jsonb`)
    if (essentialId !== null) scope = scope.where("id", "=", essentialId)
    const rows = await scope
      .orderBy("position")
      .select(["slug", "name", "sheet", "status"])
      .$narrowType<{ sheet: Record<string, unknown> }>()
      .execute()
    return rows.map(({ slug, name, sheet: raw, status }) => {
      const read = NotionSheet.fromRaw({ ...raw, figure: raw.figure_key ?? null })
      const sheet = read.practice ? new NotionSheet({ ...read, practice: CheckPractice.shown(read.practice) }) : read
      return new RevisionNotion({ slug, name, sheet, figure: byKey.get(sheet.figureKey) ?? null, status })
    })
  }
}
