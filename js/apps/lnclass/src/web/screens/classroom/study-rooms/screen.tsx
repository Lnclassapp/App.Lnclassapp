import type { ReactNode } from "react"
import { InnerHeader } from "#web/components/screens.tsx"
import { Application } from "#web/layouts/application.tsx"
import { Shell } from "#web/layouts/shell.tsx"

export type StudyRoomScreenProps = {
  title: string
  /** Le nom de la page dans l'onglet, s'il n'est pas le titre. */
  pageTitle?: string
  subtitle?: ReactNode
  backHref?: string | null
  /** Faux pour une personne sans compte : la page porte alors son <main> et son fond gris. */
  shell?: boolean
  toastsBottom?: boolean
  children: ReactNode
}

/** `study_rooms/_screen` : un écran intérieur de la salle de révision (flèche de retour, grand titre, colonne). */
export function StudyRoomScreen({
  title,
  pageTitle = title,
  subtitle,
  backHref = null,
  shell = true,
  toastsBottom = false,
  children,
}: StudyRoomScreenProps) {
  const column = (
    <div className="mx-auto w-full max-w-180 space-y-6 pb-12">
      <InnerHeader title={title} backHref={backHref} subtitle={subtitle} />
      {children}
    </div>
  )
  if (!shell)
    return (
      <Application title={pageTitle}>
        <main className="min-h-dvh bg-mist px-5 py-6">{column}</main>
      </Application>
    )
  return (
    <Shell title={pageTitle} inner toastsBottom={toastsBottom}>
      <div className="fixed inset-0 -z-10 bg-mist" aria-hidden="true" />
      <div>{column}</div>
    </Shell>
  )
}
