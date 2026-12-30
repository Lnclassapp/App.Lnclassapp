import type { Lesson } from "@lnclass/trial-contract"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect } from "react"
import { buttonClass } from "../components/button.tsx"
import { Html } from "../components/html.tsx"
import { Column, Failure, InnerHeader, Skeleton } from "../components/screen.tsx"
import { useContent, useRuntime } from "../store/context.tsx"

export const Route = createFileRoute("/lecons/$id")({ component: LessonScreen })

function LessonScreen() {
  const { id } = Route.useParams()
  const { loaded, reload } = useContent("lesson", id)
  return (
    <Column>
      {loaded.state === "loading" && <Skeleton />}
      {loaded.state === "failed" && (
        <>
          <InnerHeader title="Leçon" back={{ to: "/" }} />
          <Failure reason={loaded.reason} onRetry={reload} />
        </>
      )}
      {loaded.state === "ready" && <Reading lesson={loaded.data} fresh={loaded.fresh} />}
    </Column>
  )
}

function Reading({ lesson, fresh }: { lesson: Lesson; fresh: boolean }) {
  const runtime = useRuntime()
  const exercise = lesson.exercise_public_id

  // Leçon reçue du serveur : le réseau est là, on en profite pour garder son exercice.
  useEffect(() => {
    if (fresh) runtime.keepPackOf(exercise).catch((error: unknown) => console.warn("exercice de la leçon non gardé", error))
  }, [runtime, exercise, fresh])

  return (
    <>
      <InnerHeader title={lesson.title} subtitle={`${lesson.subject} · ${lesson.level} · ${lesson.minutes} min`} back={{ to: "/" }} />
      <article className="overflow-x-hidden rounded-card bg-white p-5 sm:p-8">
        <Html html={lesson.html} className="lesson-html" />
      </article>
      <Link to="/exercices/$id" params={{ id: exercise }} className={buttonClass({ size: "lg", full: true })}>
        Faire l'exercice
      </Link>
    </>
  )
}
