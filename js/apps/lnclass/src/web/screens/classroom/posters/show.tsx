import type { PosterModel } from "#contracts/classroom/posters.ts"
import posters from "#i18n/generated/classroom/posters.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Print } from "#web/layouts/application.tsx"
import { Poster } from "./poster.tsx"
import { PosterPrintButton } from "./print-button.tsx"

const t = scope(posters, "classroom.posters.show")

/** L'affiche d'une classe, à imprimer. */
export function Show({ classroomPublicId, poster }: PosterModel) {
  const classroom = poster.classroomName
  return (
    <Print title={t(".title", { classroom })}>
      <h1 className="sr-only">{t(".heading", { classroom })}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <PosterPrintButton>{t(".print")}</PosterPrintButton>
        <A
          href={`/classrooms/${classroomPublicId}`}
          className="inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {t(".back")}
        </A>
      </div>
      <Poster poster={poster} />
    </Print>
  )
}
