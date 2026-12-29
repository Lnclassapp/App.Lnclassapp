import type { AssignmentFollowUpModel } from "#contracts/classroom/assignment-follow-ups.ts"
import followUps from "#i18n/generated/classroom/assignment_follow_ups.ts"
import { l, scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Progress } from "./progress.tsx"
import { Remediation } from "./remediation.tsx"
import { Students } from "./students.tsx"
import { WeakestQuestions } from "./weakest-questions.tsx"

const t = scope(followUps, "classroom.assignment_follow_ups.show")

/** Le suivi d'un devoir : où en est la classe, les questions les moins réussies, quoi refaire au tableau, puis les élèves. */
export function Show({ followUp }: { followUp: AssignmentFollowUpModel }) {
  const { classroomPublicId, classroomName, exercisePublicId, exerciseTitle, materialShortname, questionCount, dueOn, assignedOn } =
    followUp
  const due = dueOn ? t(".due", { date: l(dueOn, "due_short") }) : t(".no_due")
  const meta = t(".meta", { count: questionCount, subject: materialShortname, due })
  return (
    <Shell title={exerciseTitle} navKey="classrooms">
      <div className="mx-auto max-w-3xl space-y-6 pb-12">
        <InnerHeader
          title={exerciseTitle}
          backHref={`/classrooms/${classroomPublicId}`}
          backLabel={t(".back_label")}
          subtitle={t(".subtitle", { classroom: classroomName, meta })}
        />
        <p className="sr-only">{t(".assigned_on", { date: l(assignedOn, t(".assigned_format")) })}</p>
        <Button href={`/exercises/${exercisePublicId}`} variant="secondary" icon="eye" className="w-full">
          {t(".see_exercise")}
        </Button>
        <Progress followUp={followUp} />
        <WeakestQuestions questions={followUp.weakestQuestions} />
        {followUp.remediation && <Remediation remediation={followUp.remediation} />}
        <Students followUp={followUp} />
      </div>
    </Shell>
  )
}
