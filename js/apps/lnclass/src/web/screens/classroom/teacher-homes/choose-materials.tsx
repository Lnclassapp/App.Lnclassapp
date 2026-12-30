import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"

const t = scope(teacherHomes, "classroom.teacher_homes.choose_materials")

/** L'enseignant sans matière dans l'établissement courant : « Mes matières », en fenêtre (ADR-0103 §4.6). */
export const ChooseMaterials = ({ id }: { id: string }) => (
  <div id={id}>
    <EmptyState title={t(".title")} description={t(".description")} icon="book-open">
      <ModalLink href="/profile/materials/edit" className="ui-button ui-button-secondary ui-button-md">
        <Icon name="pencil-square" size="md" />
        {t(".action")}
      </ModalLink>
    </EmptyState>
  </div>
)
