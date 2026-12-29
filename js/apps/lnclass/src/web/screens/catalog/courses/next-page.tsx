import type { MouseEvent, ReactNode } from "react"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Button, type ButtonVariant } from "#web/components/button.tsx"
import { Lazy } from "#web/components/lazy.tsx"

const t = scope(courses, "catalog.courses.page")

type NextPageProps<Page> = {
  /** Le morceau lu : la liste (`courses`) ou les leçons en cartes de l'élève (`lessons`). */
  frame: "courses" | "lessons"
  number: number
  /** La page suivante entière, ouverte sans JavaScript. */
  href: string
  className: string
  variant?: ButtonVariant
  children: (page: Page) => ReactNode
}

/** Au bas d'une liste : la page suivante, lue quand elle entre à l'écran. */
export const NextPage = <Page,>({ frame, number, href, className, variant = "secondary", children }: NextPageProps<Page>) => (
  <Lazy<Page>
    key={href}
    id={`${frame}_page_${number}`}
    path={`${href}&frame=${frame}`}
    className={className}
    loading={
      <div className="flex justify-center py-2">
        <Button href={href} variant={variant} onClick={keepInPlace}>
          {t(".more")}
        </Button>
      </div>
    }
  >
    {(page) => children(page)}
  </Lazy>
)

/** Le bouton visible, la suite se lit déjà : il n'ouvre la page suivante que sans JavaScript ou dans un nouvel onglet. */
const keepInPlace = (event: MouseEvent) => {
  if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) event.preventDefault()
}
