import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomPostsModel } from "#contracts/classroom/study-room-posts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomPosts } from "#web/screens/classroom/study-room-posts/index.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/recre/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<StudyRoomPostsModel>(pathOf(location)),
  component: () => <StudyRoomPosts page={Route.useLoaderData()} />,
})
