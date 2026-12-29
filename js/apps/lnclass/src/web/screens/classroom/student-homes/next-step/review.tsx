import type { HomeNextStep } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step.review")

/** Tout l'assigné est fait : la plus ancienne fiche à revoir. L'ouvrir la retient : jamais lue au survol. */
export const ReviewStep = ({ review }: { review: NonNullable<HomeNextStep["review"]> }) => (
  <>
    <p className="text-xs font-medium tracking-wide text-brand-strong uppercase">{t(".overline")}</p>
    <h2 id="student_next_step_title" className="mt-1 line-clamp-2 text-xl font-medium break-words text-ink">
      {review.essentialName}
    </h2>
    <p className="mt-1 text-sm text-mute">{t(".meta", { material: review.materialName })}</p>
    <Button
      href={`/courses/${review.courseSlug}#notion-${review.essentialSlug}`}
      icon="light-bulb"
      className="mt-4 w-full sm:w-auto"
      preload={false}
      aria-label={t(".open_label", { title: review.essentialName })}
    >
      {t(".open")}
    </Button>
  </>
)
