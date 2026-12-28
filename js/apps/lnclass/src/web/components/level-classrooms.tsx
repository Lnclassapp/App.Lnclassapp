import texts from "#i18n/generated/teams/level_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "./action-form.tsx"
import { Button } from "./button.tsx"
import { Modal, ModalClose } from "./modal.tsx"
import { EmptyState } from "./states.tsx"

const t = scope(texts, "teams.level_classrooms.block")

export type LevelClassroomsRow = {
  key: string
  label: string
  count: number
  /** Le niveau accepte encore une classe. */
  open: boolean
  levelSlug: string
  seriesSlug: string | null
  lastClassroom: { publicId: string; name: string } | null
}
type Props = {
  schoolStatus: string
  rows: readonly LevelClassroomsRow[]
  addUrl: string
  removeUrl: (publicId: string) => string
  manageable?: boolean
  removeWhenInactive?: boolean
}

const Gap = () => <span className="w-tap" aria-hidden="true" />

/** `shared/_level_classrooms` : ajouter la classe suivante d'un niveau, ou retirer la dernière si elle n'a jamais servi. */
export function LevelClassrooms({ schoolStatus, rows, addUrl, removeUrl, manageable = true, removeWhenInactive = true }: Props) {
  const active = schoolStatus === "active"
  const removable = manageable && (active || removeWhenInactive)
  return (
    <section
      id="school_level_classrooms"
      aria-labelledby="school_level_classrooms_title"
      className="rounded-card border border-line bg-white shadow-card"
    >
      <div className="px-4 pt-4 sm:px-5">
        <h3 id="school_level_classrooms_title" className="font-display text-lg font-medium">
          {t(".title")}
        </h3>
        <p className="mt-1 text-sm text-mute">{t(".hint")}</p>
        {!active && (
          <p id="school_level_classrooms_inactive" className="mt-2 text-sm text-warning">
            {t(".inactive")}
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <div className="p-4 sm:p-5">
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="academic-cap" />
        </div>
      ) : (
        <ul className="grid gap-x-6 px-4 pb-2 sm:grid-cols-2 sm:px-5 2xl:grid-cols-3">
          {rows.map((row) => (
            <li
              key={row.key}
              id={`level_classrooms_${row.key}`}
              className="flex items-center justify-between gap-3 border-t border-line py-2"
            >
              <span className="min-w-0 truncate font-medium">{row.label}</span>
              {/* biome-ignore lint/a11y/useSemanticElements: même rôle que la vue Rails */}
              <div
                role="group"
                aria-label={t(".count", { level: row.label, count: row.count })}
                className="flex shrink-0 items-center gap-1"
              >
                {removable ? <Remove row={row} removeUrl={removeUrl} /> : <Gap />}
                <span className="w-8 text-center font-display text-lg font-medium tabular-nums" aria-hidden="true">
                  {row.count}
                </span>
                {manageable && active && row.open ? (
                  <ActionForm action={addUrl}>
                    <input type="hidden" name="level" value={row.levelSlug} />
                    <input type="hidden" name="series" value={row.seriesSlug ?? ""} />
                    <Button type="submit" variant="secondary" icon="plus">
                      <span className="sr-only">{t(".add", { level: row.label })}</span>
                    </Button>
                  </ActionForm>
                ) : (
                  <Gap />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Remove({ row, removeUrl }: { row: LevelClassroomsRow; removeUrl: Props["removeUrl"] }) {
  const label = <span className="sr-only">{t(".remove", { level: row.label })}</span>
  const last = row.lastClassroom
  if (!last)
    return (
      <Button variant="secondary" icon="minus" disabled>
        {label}
      </Button>
    )
  const id = `remove-classroom-${row.key}`
  return (
    <Modal
      id={id}
      title={t(".remove_title", { name: last.name })}
      size="sm"
      trigger={label}
      triggerIcon="minus"
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" variant="danger" form={`${id}-form`}>
            {t(".confirm_remove")}
          </Button>
        </>
      }
    >
      <ActionForm id={`${id}-form`} action={removeUrl(last.publicId)} method="delete">
        <p className="text-sm text-mute">{t(".remove_warning")}</p>
      </ActionForm>
    </Modal>
  )
}
