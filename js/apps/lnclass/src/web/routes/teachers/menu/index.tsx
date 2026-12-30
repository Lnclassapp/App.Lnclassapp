import { createFileRoute } from "@tanstack/react-router"
import type { TeacherMenuModel } from "#contracts/classroom/teacher-menus.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeacherMenu } from "#web/screens/classroom/teacher-menus/show.tsx"

export const Route = createFileRoute("/teachers/menu/")({
  loader: ({ location }) => loadScreen<TeacherMenuModel>(pathOf(location)),
  component: TeacherMenu,
})
