import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"

const t = scope(teacherHomes, "classroom.teacher_homes.add_classroom_card")

/** « Ajoutez vos classes » : l'accueil d'un enseignant sans classe qui a déjà donné un devoir. */
export function AddClassroomCard({ schoolLabel }: { schoolLabel: string }) {
  const logo = useBrandLogo({ teacher: true })
  return (
    <div id="add_classroom" className="relative flex flex-col gap-3 rounded-card border border-line bg-white p-5 shadow-card">
      <p className="mr-10 truncate text-xs font-medium tracking-wide text-brand-strong uppercase">{schoolLabel}</p>
      <img src={asset(logo)} alt="" className="absolute top-5 right-5 size-4.5 rounded-sm" />
      <h3 className="text-lg font-medium text-ink">{t(".empty_title")}</h3>
      <p className="text-meta text-mute">{t(".empty_description")}</p>
      <Button href="/teachers/classrooms" full>
        {t(".action")}
      </Button>
    </div>
  )
}
