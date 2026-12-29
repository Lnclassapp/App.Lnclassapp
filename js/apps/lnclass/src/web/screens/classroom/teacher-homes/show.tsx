import { Fragment, type ReactNode, Suspense } from "react"
import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { InstallBanner } from "#web/components/install-banner.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { HOME_SECTIONS } from "#web/lib/navigation.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { Carousel } from "#web/screens/communication/messages/views.ts"
import { onlyMaterial } from "../teacher-home-helper.ts"
import { AddClassroomCard } from "./add-classroom-card.tsx"
import { ChooseMaterials } from "./choose-materials.tsx"
import { CourseLevels } from "./course-levels.tsx"
import { GettingStarted } from "./getting-started.tsx"
import { History } from "./history.tsx"
import { PendingColleagues } from "./pending-colleagues.tsx"
import { ToFollow } from "./to-follow.tsx"
import { Today } from "./today.tsx"

const t = scope(teacherHomes, "classroom.teacher_homes")

/** L'accueil enseignant : la liste de démarrage tant qu'aucun devoir n'est donné, puis les sections, jamais vides. */
export function TeacherHome(home: TeacherHomeModel) {
  const { gettingStarted, courseLevels, materials, announcements, pendingColleagues } = home
  const isInApp = useShell().app !== null
  const sections: Readonly<Record<string, ReactNode>> = {
    today: <Today {...home} />,
    classrooms: <Classrooms {...home} />,
    courses: <Courses {...home} />,
    announcements: announcements.anyReadable && (
      <div className="min-w-0">
        <Suspense>
          <Carousel carousel={announcements} student />
        </Suspense>
      </div>
    ),
    history: <History {...home} badges={materials.length > 1} />,
  }
  return (
    <Shell title={t(".show.page_title")} homeBand wave>
      <h1 className="sr-only">{t(".show.page_title")}</h1>
      {/* La feuille grise aux coins arrondis recouvre le bandeau de 28 px ; data-bleed-keep : les cartes restent dans la marge. */}
      <div
        id="teacher_home_sheet"
        className={cx(
          "min-h-dvh min-w-0 bg-mist pb-12 lg:min-h-screen",
          !isInApp && "relative -mt-wave-lap rounded-t-wave pt-4 lg:mt-0 lg:rounded-none lg:pt-0",
        )}
      >
        <div
          id="teacher_home"
          data-bleed-keep=""
          className={cx("mx-auto w-full max-w-180 space-y-3 px-gutter lg:max-w-228 lg:space-y-6 lg:px-8 lg:py-8", isInApp && "pt-6")}
        >
          {gettingStarted && <GettingStarted {...gettingStarted} courseLevels={courseLevels} materials={materials} />}
          {HOME_SECTIONS.teacher.map(({ key }) => (
            <Fragment key={key}>{sections[key]}</Fragment>
          ))}
          {pendingColleagues && (
            <div className="min-w-0">
              <PendingColleagues {...pendingColleagues} />
            </div>
          )}
        </div>
      </div>
      {/* biome-ignore lint/a11y/useValidAriaRole: le rôle du compte, pas un rôle ARIA */}
      <InstallBanner role="teacher" />
    </Shell>
  )
}

/** Sans classe, la liste de démarrage porte leur déclaration ; à son défaut (un devoir donné l'an dernier), cette carte est la seule porte. */
function Classrooms({ classrooms, history, gettingStarted, schoolLabel }: TeacherHomeModel) {
  if (classrooms.length > 0) return <ToFollow classrooms={classrooms} history={history} />
  if (gettingStarted) return null
  return (
    <section id="teacher_home_classrooms" aria-labelledby="teacher_home_classrooms_title" className="min-w-0">
      <h2 id="teacher_home_classrooms_title" className="sr-only">
        {t(".to_follow.title_all")}
      </h2>
      <AddClassroomCard schoolLabel={schoolLabel} />
    </section>
  )
}

/** « Fiches de cours » ; sans matière dans cet établissement, une invitation à les choisir, jamais une grille vide. */
function Courses({ courseLevels, materials, invite }: TeacherHomeModel) {
  const material = onlyMaterial(materials)
  return (
    <section id="teacher_home_courses" aria-labelledby="teacher_home_courses_title">
      <h2 id="teacher_home_courses_title" className="sr-only lg:not-sr-only lg:px-4 lg:pb-2 lg:text-sm lg:font-semibold lg:text-mute">
        {material ? t(".show.courses_title_material", { material: material.name }) : t(".show.courses_title")}
      </h2>
      {materials.length === 0 ? (
        <ChooseMaterials id="teacher_home_courses_no_materials" />
      ) : (
        <CourseLevels courseLevels={courseLevels} materials={materials} invite={invite} />
      )}
    </section>
  )
}
