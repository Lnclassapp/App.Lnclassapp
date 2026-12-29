import type { PosterCard } from "#contracts/classroom/posters.ts"
import posters from "#i18n/generated/classroom/posters.ts"
import { scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { ClassJoinQr } from "#web/screens/classroom/join-qr-helper.ts"

const t = scope(posters, "classroom.posters.poster")
const STEPS = ["scan", "student", "secret"] as const

/** Une affiche par feuille : le QR, l'adresse à taper et les trois gestes de l'élève. */
export function Poster({ poster: { classroomName, schoolName, joinUrl } }: { poster: PosterCard }) {
  return (
    <article className="mx-auto flex max-w-180 flex-col items-center gap-8 py-8 text-center break-inside-avoid break-after-page last:break-after-auto">
      <header className="flex items-center gap-3">
        <img src={asset(useBrandLogo())} alt="" width={40} height={40} className="size-10 rounded-sm" />
        <p className="font-display text-2xl text-ink">{t(".brand")}</p>
      </header>
      <h2 className="font-display text-6xl font-medium text-ink">{classroomName}</h2>
      <p className="text-2xl text-mute">{schoolName}</p>
      <figure role="img" aria-label={t(".qr_label")} className="size-72 print:size-96">
        <ClassJoinQr joinUrl={joinUrl} />
      </figure>
      <p className="break-all font-mono text-xl text-ink">{joinUrl.replace(/^https?:\/\//, "")}</p>
      <ol className="flex flex-col gap-4 text-left">
        {STEPS.map((step, index) => (
          <li key={step} className="flex items-center gap-4 text-2xl text-ink">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-2xl text-on-brand" aria-hidden="true">
              {index + 1}
            </span>
            {t(`.steps.${step}`)}
          </li>
        ))}
      </ol>
      <p className="text-lg text-mute">{t(".footer")}</p>
    </article>
  )
}
