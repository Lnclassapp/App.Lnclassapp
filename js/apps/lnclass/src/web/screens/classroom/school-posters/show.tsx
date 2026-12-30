import type { SchoolPostersModel } from "#contracts/classroom/school-posters.ts"
import texts from "#i18n/generated/classroom/posters.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Print } from "#web/layouts/application.tsx"
import { Poster } from "#web/screens/classroom/posters/poster.tsx"
import { PosterPrintButton } from "#web/screens/classroom/posters/print-button.tsx"

const t = scope(texts, "classroom.school_posters.show")

/** Les affiches des classes ouvertes d'un établissement, une par feuille. */
export function Show({ schoolName: school, backHref, posters }: SchoolPostersModel) {
  return (
    <Print title={t(".title", { school })}>
      <h1 className="sr-only">{t(".heading", { school })}</h1>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        {posters.length > 0 && <PosterPrintButton>{t(".print", { count: posters.length })}</PosterPrintButton>}
        <A href={backHref} className="text-sm font-medium text-brand-strong underline-offset-4 hover:underline">
          {t(".back")}
        </A>
      </div>
      {posters.length === 0 ? (
        <p className="text-mute">{t(".empty")}</p>
      ) : (
        posters.map((poster) => <Poster key={poster.joinUrl} poster={poster} />)
      )}
    </Print>
  )
}
