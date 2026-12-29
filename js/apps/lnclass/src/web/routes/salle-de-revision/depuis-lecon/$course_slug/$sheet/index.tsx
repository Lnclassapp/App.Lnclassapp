import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomLessonTargetsModel } from "#contracts/classroom/study-room-lesson-targets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomLessonTargets } from "#web/screens/classroom/study-room-lesson-targets/show.tsx"

export const Route = createFileRoute("/salle-de-revision/depuis-lecon/$course_slug/$sheet/")({
  loader: ({ location }) => loadScreen<StudyRoomLessonTargetsModel>(pathOf(location)),
  component: () => <StudyRoomLessonTargets {...Route.useLoaderData()} />,
})
