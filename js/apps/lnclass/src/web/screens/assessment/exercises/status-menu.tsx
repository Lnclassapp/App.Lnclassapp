import type { ExerciseModel } from "#contracts/assessment/exercises.ts"
import messages from "#i18n/generated/assessment/exercises.ts"
import { scope } from "#i18n/index.ts"
import { Dropdown } from "#web/components/dropdown.tsx"
import { ContentStatusPanel, ContentTransitionItems } from "#web/screens/catalog/content-status-helper.ts"

const t = scope(messages, "assessment.exercises.show")
type StatusProps = Pick<ExerciseModel, "publicId" | "title"> & { status: NonNullable<ExerciseModel["status"]> }

/** Le statut du contenu et ses changements : l'équipe seule. */
export const StatusMenu = ({ publicId, title, status }: StatusProps) => (
  <div className="flex flex-wrap items-center gap-2">
    <ContentStatusPanel type="exercise" contentKey={publicId} status={status} />
    <Dropdown label={t(".actions", { name: title })} id="exercise-actions-menu" fixed>
      <ContentTransitionItems type="exercise" contentKey={publicId} status={status} />
    </Dropdown>
  </div>
)
