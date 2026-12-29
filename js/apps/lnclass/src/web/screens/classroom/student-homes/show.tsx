import { lazyRouteComponent } from "@tanstack/react-router"
import { lazy, type ReactNode, Suspense, useEffect, useState } from "react"
import type { StudentClassroomChoiceModel } from "#contracts/classroom/student-classroom-choices.ts"
import type { HomeHistoryModel, StudentHomeModel } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { InstallBanner } from "#web/components/install-banner.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { toast } from "#web/lib/toasts.ts"
import { HomeNotice } from "../../billing/subscriptions/home-notice.tsx"
import { Carousel } from "../../communication/messages/views.ts"
import { isPickerPage } from "../use-picker-page.ts"
import { Band } from "./band.tsx"
import { Head } from "./head.tsx"
import { InviteBanner } from "./invite-banner.tsx"
import { inviteTeacherHref } from "./invite-teacher.tsx"
import { NextStep } from "./next-step.tsx"
import { Subjects } from "./subjects.tsx"
import { ToDo } from "./to-do.tsx"
import { ChooseClass } from "./views.ts"

const t = scope(studentHomes, "classroom.student_homes.show")
/** L'adresse des dernières copies, lues après la page. */
export const RECENT_ACTIVITY_PATH = "/students/recent-activity"

// Rarement vus, ou plus bas dans la page : leur code ne pèse pas sur l'ouverture.
const RefusedChoice = lazyRouteComponent(() => import("../student-classroom-choices/new.tsx"), "NewStudentClassroomChoice")
const History = lazy(() =>
  import("./history.tsx").then(
    (screen) => ({ default: screen.History }),
    () => ({ default: () => null }),
  ),
)
const PendingCopies = lazy(() =>
  import("../../shared/offline/pending-copies.tsx").then(
    (screen): { default: () => ReactNode } => ({ default: screen.PendingCopies }),
    () => ({ default: () => null }),
  ),
)

/** L'accueil de l'élève ; un code de classe refusé affiche « Choisis ta classe » avec ses erreurs, comme en Rails. */
export function StudentHomePage({ model }: { model: StudentHomeModel }) {
  const [refusal, setRefusal] = useState<{ on: StudentHomeModel; page: StudentClassroomChoiceModel } | null>(null)
  const removed = model.withoutClassroom?.removed
  useEffect(() => {
    if (removed) toast(removed, { type: "warning" })
  }, [removed])

  if (refusal?.on === model) return <RefusedChoice {...refusal.page} />
  return (
    <Shell title={t(".page_title")} homeBand={<Band home={model.home} />} wave firstExercisePrompt>
      <h1 className="sr-only">{t(".page_title")}</h1>
      <Home
        model={model}
        onRefusal={async (data) => {
          if (!isPickerPage(data)) return
          await RefusedChoice.preload?.()
          setRefusal({ on: model, page: data as StudentClassroomChoiceModel })
        }}
      />
      {/* biome-ignore lint/a11y/useValidAriaRole: le rôle du compte, pas un rôle ARIA */}
      <InstallBanner role="student" />
    </Shell>
  )
}

/** Au téléphone, des bandes pleine largeur dont la première recouvre le bandeau ; dès lg, une colonne centrée. */
function Home({ model, onRefusal }: { model: StudentHomeModel; onRefusal: (data: unknown) => void }) {
  const { today, access, announcements, subjects, home } = model
  // La coque Android n'a pas de bandeau : rien ne recouvre.
  const overlap = useShell().app === null
  return (
    <div
      id="student_home"
      className="flow-root min-w-0 bg-mist pb-12 lg:mx-auto lg:w-full lg:max-w-180 lg:space-y-6 lg:bg-transparent lg:px-8 lg:py-8 lg:pb-12"
    >
      <div className={cx("bg-white lg:bg-transparent", { "-mt-wave-lap rounded-t-wave lg:mt-0 lg:rounded-none": overlap })}>
        {home ? (
          <>
            <Head home={home} />
            <NextStep step={home.nextStep} activated={home.activated} today={today} access={access} overlap={overlap} />
            <div className="px-1 pt-4 pb-6 lg:px-0 lg:pt-8 lg:pb-0">
              <Subjects subjects={subjects} />
            </div>
          </>
        ) : (
          <>
            <Suspense>
              <ChooseClass archived={model.withoutClassroom.archived} overlap={overlap} onFailure={({ data }) => onRefusal(data)} />
            </Suspense>
            {subjects.length > 0 && (
              <div className="px-1 pt-6 pb-6 lg:px-0 lg:pb-0">
                <Subjects subjects={subjects} />
              </div>
            )}
          </>
        )}
        {/* Accès bloqué : c'est la carte qui le dit, un seul avis. */}
        <div className="space-y-3 px-5 empty:hidden lg:px-0">
          {!(home && access.status === "blocked") && <HomeNotice access={access} />}
          <Suspense>
            <PendingCopies />
          </Suspense>
        </div>
      </div>
      <Suspense>{announcements.anyReadable && <Carousel carousel={announcements} student />}</Suspense>
      {home && (
        <>
          {/* Sans annonce, le blanc de la grille se prolonge : pas de second espace au-dessus de « À faire ». */}
          <div className={cx("bg-white px-1 pb-3 lg:space-y-6 lg:bg-transparent lg:p-0", { "pt-4": announcements.anyReadable })}>
            <div className="pb-3 empty:hidden lg:p-0">
              <ToDo exercises={home.toDo} today={today} />
            </div>
            <Lazy<HomeHistoryModel>
              path={RECENT_ACTIVITY_PATH}
              id="student_home_recent_activity"
              className="block min-h-px"
              loading={null}
              error={() => null}
            >
              {(history) => (
                <Suspense>
                  <History model={history} />
                </Suspense>
              )}
            </Lazy>
          </div>
          <div className="space-y-3 px-5 pt-6 lg:p-0">
            {home.teacherSignupUrl && (
              <InviteBanner
                inviteHref={inviteTeacherHref({ classroom: home.classroomName, school: home.schoolName, link: home.teacherSignupUrl })}
              />
            )}
          </div>
        </>
      )}
    </div>
  )
}
