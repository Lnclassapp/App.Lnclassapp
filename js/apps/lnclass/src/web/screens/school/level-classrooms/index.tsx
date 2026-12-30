import type { SchoolScope } from "#contracts/school/school-searches.ts"
import currentClassroom from "#i18n/generated/classroom/student_classroom_choices.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope as translations } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"
import type { ClassPickerState } from "../../classroom/use-class-picker.ts"
import { PickerList } from "../picker-list.tsx"

const t = translations(studentRegistrations, "classroom.student_registrations.class_picker")
const tCurrent = translations(currentClassroom, "classroom.student_registrations.class_picker")

/** Les classes actives d'un niveau, en grandes cases ; jamais d'effectif ni d'enseignant (IL-04). */
export function LevelClassrooms({
  scope,
  picker,
  error: serverError,
}: {
  scope: SchoolScope
  picker: ClassPickerState
  error?: string | null | undefined
}) {
  const classrooms = picker.classrooms.data?.classrooms ?? null
  // Le refus vaut pour la liste de la page, pas pour celle d'un autre niveau.
  const error = picker.classrooms.initial ? serverError : null
  const errorId = `${scope}_classroom_public_id_error`
  return (
    <PickerList
      id="picker_classrooms"
      list={picker.classrooms}
      rows={classrooms}
      after={
        error && (
          <p id={errorId} className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-error">
            <Icon name="exclamation-circle" variant="mini" size="sm" />
            {error}
          </p>
        )
      }
    >
      <p className="sr-only">{t(".classrooms_found", { count: classrooms?.length ?? 0 })}</p>
      <div className="grid grid-cols-2 gap-3 min-[700px]:grid-cols-4">
        {classrooms?.map((row) => {
          const { publicId, name, full } = row
          const closed = picker.isClosed(row)
          return (
            <label
              key={publicId}
              className={cx(
                "group relative flex min-h-16 flex-col justify-center gap-1 rounded-ln border border-line px-4 py-3",
                closed
                  ? "border-dashed opacity-60"
                  : "bg-white text-ink transition has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand-strong",
              )}
            >
              <input
                type="radio"
                name={`${scope}[classroom_public_id]`}
                id={`${scope}_classroom_public_id_${publicId.toLowerCase()}`}
                value={publicId}
                checked={picker.classroomPublicId === publicId}
                onChange={() => picker.pickClassroom(publicId)}
                required
                disabled={closed}
                className={cx(
                  "absolute inset-0 appearance-none rounded-ln focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
                  !closed && "cursor-pointer",
                )}
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? errorId : undefined}
              />
              <span className="pr-6 font-display text-lg leading-tight font-medium">{name}</span>
              {/* La classe actuelle dit « Ta classe » à la place de « Complète » ; le badge entre dans le nom du radio. */}
              {closed && (
                <span>
                  <Badge tone="neutral" size="sm">
                    {picker.isMine(row) ? tCurrent(".current") : full && t(".full")}
                  </Badge>
                </span>
              )}
              <Icon name="check-circle" className="absolute top-3 right-3 hidden group-has-checked:block" />
            </label>
          )
        })}
      </div>
    </PickerList>
  )
}
