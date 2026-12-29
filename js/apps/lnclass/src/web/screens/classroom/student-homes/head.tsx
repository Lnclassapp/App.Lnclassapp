import type { StudentHome } from "#contracts/classroom/student-homes.ts"
import { ClassLink } from "./class-link.tsx"
import { Week } from "./week.tsx"

/** Dès lg, sans bandeau : la classe et la série en tête de colonne. */
export const Head = ({ home }: { home: StudentHome }) => (
  <div id="student_head" className="mb-4 flex items-center justify-between gap-4 max-lg:hidden">
    <ClassLink home={home} id="student_head_class" tone="column" />
    <Week days={home.daysWorked} id="student_head_week" tone="column" />
  </div>
)
