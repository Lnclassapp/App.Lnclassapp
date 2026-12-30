import type { JoinModel } from "#contracts/classroom/joins.ts"
import joins from "#i18n/generated/classroom/joins.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"

const t = scope(joins, "classroom.joins.classroom_preview")

/** La classe du lien : sa classe, son établissement, son niveau ; ni effectif, ni enseignant, ni élève. */
export const ClassroomPreview = ({ preview }: { preview: NonNullable<JoinModel["preview"]> }) => (
  <div id="classroom-preview" className="flex items-center gap-3 rounded-ln border border-brand/30 bg-brand-soft px-4 py-3">
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-brand-strong">
      <Icon name="academic-cap" />
    </span>
    <div className="min-w-0">
      <p className="text-xs font-medium tracking-wider text-mute uppercase">{t(".label")}</p>
      <p className="font-display font-medium text-ink">
        {preview.classroomName} — {preview.schoolName}
      </p>
      <p className="text-sm text-mute">{t(".level", { level: preview.levelName })}</p>
      {preview.archived && (
        <p id="classroom-archived" role="alert" className="mt-2 text-sm font-medium text-error">
          {t(".archived")}
        </p>
      )}
    </div>
  </div>
)
