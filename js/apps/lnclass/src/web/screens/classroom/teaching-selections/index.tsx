import { useState } from "react"
import type { TeachingSelectionModel } from "#contracts/classroom/teaching-selections.ts"
import type { TeachingReply } from "#contracts/classroom/teachings.ts"
import teachingSelections from "#i18n/generated/classroom/teaching_selections.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { Counter } from "../teachings/counter.tsx"
import { LevelGroup } from "./level-group.tsx"

const t = scope(teachingSelections, "classroom.teaching_selections.index")
const ERROR_ID = "teacher-onboarding-error"

/** « Quelles classes enseignez-vous ? » : une carte par niveau, une bascule par classe ; « Terminer » tant que ce n'est pas fait. */
export function TeachingSelection(served: TeachingSelectionModel) {
  const { selection, toggled } = useToggles(served)
  const { schoolLabel, onboarded, levels, declaredCount } = selection
  const subtitle = (
    <>
      {t(".at_school", { school: schoolLabel })}
      {levels.length > 0 && (
        <>
          {" · "}
          <Counter count={declaredCount} />.
        </>
      )}{" "}
      {t(".hint")}
    </>
  )
  return (
    <Shell title={t(".page_title")} navKey="classrooms">
      {/* Un fond teinté fixe derrière la page, pour que les cartes blanches se détachent. */}
      <div className="fixed inset-0 -z-10 bg-mist" aria-hidden="true" />
      <div className="mx-auto w-full max-w-3xl">
        <InnerHeader title={t(".title")} subtitle={subtitle} backHref={onboarded ? "/teachers" : null} />
        {levels.length === 0 ? (
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="user-group" />
        ) : (
          <>
            <div className="mt-4 space-y-5">
              {levels.map((level) => (
                <LevelGroup key={level.name} level={level} onToggled={toggled} />
              ))}
            </div>
            {!onboarded && <Finish />}
          </>
        )}
      </div>
    </Shell>
  )
}

/** « Terminer », collé en bas de l'écran du téléphone ; sans classe cochée, la raison au-dessus. */
const Finish = () => (
  <ActionForm
    action="/teachers/onboarding"
    id="teacher-onboarding-form"
    className="sticky bottom-0 -mx-gutter mt-6 flex flex-col gap-2 border-t border-line bg-mist px-gutter py-3 lg:static lg:mx-0 lg:items-end lg:border-0 lg:bg-transparent lg:p-0"
  >
    {({ errors }) => <FinishFields error={errors["base"]?.[0]} />}
  </ActionForm>
)

const FinishFields = ({ error }: { error: string | undefined }) => (
  <>
    {error && (
      <p id={ERROR_ID} role="alert" className="rounded-ln bg-error-soft px-4 py-2 text-sm font-medium text-error">
        {error}
      </p>
    )}
    <Button type="submit" size="lg" className="w-full lg:w-60" aria-describedby={error && ERROR_ID}>
      {t(".finish")}
    </Button>
  </>
)

/** La sélection servie, corrigée sur place par chaque bascule : le bouton et le compteur changent ensemble, sans relire la page. */
function useToggles(served: TeachingSelectionModel) {
  const router = useMaybeRouter()
  const [state, setState] = useState({ served, selection: served })
  const isStale = state.served.levels !== served.levels
  if (isStale) setState({ served, selection: served })
  const toggled = ({ classroom, declaredCount }: TeachingReply) => {
    // Rien de gardé n'est vrai après une écriture : l'accueil se relira.
    router?.clearCache()
    setState((current) => ({ ...current, selection: replace(current.selection, classroom, declaredCount) }))
  }
  return { selection: isStale ? served : state.selection, toggled }
}

const replace = (
  selection: TeachingSelectionModel,
  classroom: TeachingReply["classroom"],
  declaredCount: number,
): TeachingSelectionModel => ({
  ...selection,
  declaredCount,
  levels: selection.levels.map((level) => ({
    ...level,
    classrooms: level.classrooms.map((row) => (row.publicId === classroom.publicId ? classroom : row)),
  })),
})
