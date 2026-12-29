import type { ReactElement, ReactNode } from "react"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { FirstExercisePrompt } from "#web/components/first-exercise-prompt.tsx"
import { BottomBar, Header, HomeBand, Sidebar } from "#web/components/navigation.tsx"
import { OfflineBanner } from "#web/components/offline-banner.tsx"
import { cx } from "#web/lib/cx.ts"
import { useFrame } from "#web/lib/frame.ts"
import { hasAccountPanel, hasBottomBar } from "#web/lib/navigation.ts"
import { useShell, useShellUser } from "#web/lib/shell-context.tsx"
import { Title } from "./title.tsx"

const t = scope(navigation, "layouts.shell")

export type ShellProps = {
  /** `page_title` : le nom de la page dans l'onglet. */
  title: string | null
  /** `content_for :nav_key` : la destination allumée quand l'adresse ne suffit pas. */
  navKey?: string | null
  /** `:focus` : la séance d'exercice, sans en-tête ni menu ; l'écran rend tout son cadre. */
  focus?: boolean
  /** `:inner` : une matière, une leçon ; fond gris, sans en-tête ni menu. */
  inner?: boolean
  /** `:home_band` : l'accueil et son bandeau bleu au téléphone ; un élément remplace le bandeau commun (élève). */
  homeBand?: boolean | ReactElement
  /** `:wave_home` : l'accueil rend sa propre colonne. */
  wave?: boolean
  /** `:toasts_bottom` : les notifications passent en bas au téléphone. */
  toastsBottom?: boolean
  /** `:account_menu` : des `DropdownItem` en tête du menu du compte (équipe, direction). */
  accountMenu?: ReactNode
  /** `:first_exercise_prompt` : l'accueil de l'élève propose son premier exercice. */
  firstExercisePrompt?: boolean
  children: ReactNode
}

/** `layouts/shell` : le cadre des espaces connectés. Dans une fenêtre, l'écran s'affiche seul. */
export const Shell = (props: ShellProps) => (useFrame() ? props.children : <Page {...props} />)

function Page({
  title,
  navKey = null,
  focus = false,
  inner: asInner = false,
  homeBand = false,
  wave: asWave = false,
  toastsBottom = false,
  accountMenu,
  firstExercisePrompt = false,
  children,
}: ShellProps) {
  const user = useShellUser()
  const shell = useShell()
  const { role } = user
  // La coque Android porte ses propres barres : aucune navigation du site, ni marge réservée.
  const inApp = shell.app !== null
  const framed = !inApp && !focus
  const bottomBar = framed && hasBottomBar(role)
  const inner = !focus && asInner
  const wave = !focus && asWave
  // L'enseignant n'a la barre du haut que sur son accueil ; ailleurs, chaque page commence par son retour.
  const header = !inner && (role !== "teacher" || Boolean(homeBand))
  return (
    <>
      <Title>{title}</Title>
      {framed && (
        <>
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
          >
            {t(".skip")}
          </a>
          {role === "student" && <div className={cx("fixed inset-0 -z-10 bg-mist", !inner && "hidden lg:block")} aria-hidden="true" />}
          {!inner && (
            <>
              {header && <Header user={user} homeBand={Boolean(homeBand)} accountMenu={accountMenu} />}
              <Sidebar user={user} header={header} navKey={navKey} />
            </>
          )}
        </>
      )}
      <main
        id="main"
        tabIndex={-1}
        data-toasts-bottom={toastsBottom ? "" : undefined}
        className={cx("focus:outline-none", bottomBar ? "pb-28 lg:pb-12" : framed && !wave && "pb-12", framed && !inner && "lg:pl-rail")}
      >
        <OfflineBanner role={role} />
        {focus ? (
          children
        ) : (
          <>
            {homeBand && !inApp && hasAccountPanel(role) && (
              <div className="lg:hidden">{homeBand === true ? <HomeBand role={role} user={user} /> : homeBand}</div>
            )}
            {wave ? (
              children
            ) : (
              <div className="mx-auto max-w-page px-gutter py-6 lg:px-8 lg:py-8" data-bleed="">
                {children}
              </div>
            )}
          </>
        )}
      </main>
      {!focus && firstExercisePrompt && shell.firstExercisePrompt && <FirstExercisePrompt />}
      {bottomBar && <BottomBar user={user} navKey={navKey} />}
    </>
  )
}
