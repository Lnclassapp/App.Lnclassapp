import { createFileRoute } from "@tanstack/react-router"
import type { StudentMenuModel } from "#contracts/classroom/student-menus.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudentMenu } from "#web/screens/classroom/student-menus/show.tsx"

export const Route = createFileRoute("/students/menu/")({
  loader: ({ location }) => loadScreen<StudentMenuModel>(pathOf(location)),
  component: StudentMenu,
})
