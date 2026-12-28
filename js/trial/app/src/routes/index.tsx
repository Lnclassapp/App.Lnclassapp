import type { Home } from "@lnclass/trial-contract"
import { createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { AccountDialog } from "../components/account-dialog.tsx"
import { plural } from "../components/banners.tsx"
import { Icon } from "../components/icon.tsx"
import { InstallCard } from "../components/install-card.tsx"
import { Failure, Group, Row, Skeleton } from "../components/screen.tsx"
import { illustrationOf } from "../components/subject.ts"
import { useObservable } from "../lib/observable.ts"
import { markReady } from "../measures/ready.ts"
import { useContent, useRuntime, useStudent } from "../store/context.tsx"

export const Route = createFileRoute("/")({ component: HomeScreen })

function HomeScreen() {
  const student = useStudent()
  const { loaded, reload } = useContent("home", "")
  const [account, setAccount] = useState(false)
  const waiting = useObservable(useRuntime().copies, []).filter((copy) => copy.status === "pending").length

  useEffect(() => {
    if (loaded.state === "ready") markReady("home", true)
  }, [loaded.state])

  return (
    <>
      <header className="bg-brand pb-20 text-on-brand lg:bg-transparent lg:pb-4 lg:text-ink">
        <div className="mx-auto flex max-w-180 items-center gap-3 px-gutter pt-4">
          <h1 className="min-w-0 flex-1 text-2xl font-bold text-balance">Bonjour {student.first_name}</h1>
          <button
            type="button"
            aria-label="Mon compte"
            onClick={() => setAccount(true)}
            className="grid size-tap shrink-0 place-items-center rounded-full bg-white text-lg font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
          >
            {student.first_name.charAt(0)}
          </button>
        </div>
      </header>
      <main className="mx-auto -mt-14 max-w-180 space-y-6 px-gutter pb-12 lg:mt-0">
        {loaded.state === "loading" && <Skeleton />}
        {loaded.state === "failed" && <Failure reason={loaded.reason} onRetry={reload} />}
        {loaded.state === "ready" && loaded.data.lessons.length > 0 && <Lessons lessons={loaded.data.lessons} />}
        <Group title="Mes copies" bare>
          <Row
            to={{ to: "/copies" }}
            icon={<Icon name="copies" className="size-6" />}
            title="Mes copies"
            detail={waiting > 0 ? plural(waiting, "1 copie à envoyer", "%{count} copies à envoyer") : "Tes notes et tes envois"}
          />
        </Group>
        <InstallCard />
      </main>
      {account && <AccountDialog onClose={() => setAccount(false)} />}
    </>
  )
}

function Lessons({ lessons }: { lessons: Home["lessons"] }) {
  return (
    <Group title="Mes leçons" lifted>
      {lessons.map((lesson) => {
        const { image, tint } = illustrationOf(lesson.subject)
        return (
          <Row
            key={lesson.public_id}
            to={{ to: "/lecons/$id", params: { id: lesson.public_id } }}
            icon={<img src={image} alt="" className="size-7" />}
            tint={tint}
            title={lesson.title}
            detail={`${lesson.subject} · ${lesson.level} · ${lesson.minutes} min`}
          />
        )
      })}
    </Group>
  )
}
