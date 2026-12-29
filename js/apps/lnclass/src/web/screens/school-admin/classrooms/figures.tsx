import type { ReactNode } from "react"
import type { FiguresModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { directionChangeText, directionRatio } from "../direction-home-helper.ts"

const t = scope(classrooms, "school_admin.classrooms.figures")

const Tile = ({ value, label, children }: { value: string | number; label: string; children?: ReactNode }) => (
  <li className="min-w-0 rounded-card border border-line bg-white p-3">
    <span className="block font-display text-xl font-medium tabular-nums">{value}</span>
    <span className="block text-xs text-mute">{label}</span>
    {children}
  </li>
)

/** Élèves qui ont travaillé (l'écart se dit en texte), devoirs rendus, classes. */
export function Figures({ figures }: { figures: FiguresModel }) {
  const change = directionChangeText(figures.workedChange)
  return (
    <ul id="direction_home_figures" className="grid grid-cols-3 gap-2 lg:gap-3">
      <Tile value={directionRatio(figures.studentsWorked)} label={t(".students_worked")}>
        {change && <span className="block text-xs text-mute tabular-nums">{change}</span>}
      </Tile>
      <Tile value={directionRatio(figures.submitted)} label={t(".submitted")} />
      <Tile value={figures.classrooms} label={t(".classrooms", { count: figures.classrooms })} />
    </ul>
  )
}
