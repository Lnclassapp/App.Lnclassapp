import { createFileRoute } from "@tanstack/react-router"
import type { ConfirmClassroomChangeModel, StudentClassroomChangeModel } from "#contracts/classroom/student-classroom-changes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ConfirmStudentClassroomChange } from "#web/screens/classroom/student-classroom-changes/confirm.tsx"
import { NewStudentClassroomChange } from "#web/screens/classroom/student-classroom-changes/new.tsx"

/** Une classe impossible (complète, la même, introuvable) rend ici la page « Changer de classe » avec sa raison, au statut du refus. */
export const Route = createFileRoute("/students/classroom/change/confirm/")({
  loader: ({ location }) => loadScreen<ConfirmClassroomChangeModel | StudentClassroomChangeModel>(pathOf(location), { keepRefusals: true }),
  component: () => {
    const model = Route.useLoaderData()
    return "picker" in model ? <NewStudentClassroomChange {...model} /> : <ConfirmStudentClassroomChange {...model} />
  },
})
