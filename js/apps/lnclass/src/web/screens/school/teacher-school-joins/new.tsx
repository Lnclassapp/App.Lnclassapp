import type { TeacherSchoolJoinModel } from "#contracts/school/teacher-school-joins.ts"
import texts from "#i18n/generated/school/teacher_school_joins.ts"
import { scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import type { IconName } from "#web/components/icon.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { homePathFor, MAX_TEACHER_SCHOOLS } from "#web/lib/navigation.ts"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { useRefusedScreen } from "../../identity/use-refused-screen.ts"

const t = scope(texts, "school.teacher_school_joins.new")
const HOME = homePathFor("teacher")

/** Un lien d'invitation ouvert par un enseignant connecté : confirmer, ou dire pourquoi il ne sert pas. */
export function TeacherSchoolJoin({ model: loaded }: { model: TeacherSchoolJoinModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  return (
    <Shell title={t(".page_title")}>
      <div className="mx-auto max-w-lg">
        <BackLink label={t(".back")} href={HOME} />
        {model.stage === "confirm" ? (
          <Confirm key={version} invite={model} onFailure={onFailure} />
        ) : model.stage === "already" ? (
          <EmptyState title={t(".already.title", { school: model.schoolName })} icon="building-library" heading="h1">
            <ButtonTo
              action="/teachers/current-school"
              method="patch"
              body={{ school_public_id: model.schoolPublicId }}
              form={{ id: "go-school-form" }}
              className="inline-flex min-h-tap cursor-pointer items-center gap-2 rounded-ln bg-brand px-5 font-medium text-on-brand hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-brand"
            >
              {t(".already.go")}
            </ButtonTo>
          </EmptyState>
        ) : (
          <EmptyState
            title={t(`.${model.stage}.title`, { max: MAX_TEACHER_SCHOOLS })}
            description={t(`.${model.stage}.description`)}
            icon={ICONS[model.stage]}
            heading="h1"
            action={{ label: t(".schools"), href: "/teachers/schools", variant: "primary" }}
          />
        )}
      </div>
    </Shell>
  )
}

const ICONS = { limit: "building-library", sponsor: "user-plus", invalid: "link-slash" } as const satisfies Record<string, IconName>

type ConfirmProps = {
  invite: Extract<TeacherSchoolJoinModel, { stage: "confirm" }>
  onFailure: NonNullable<ActionOptions<unknown>["onFailure"]>
}

const Confirm = ({ invite: { token, schoolName, drenaName, inviter, channel }, onFailure }: ConfirmProps) => (
  <Card id="join_school" padding="md">
    <h1 className="font-display text-xl font-medium text-ink">{t(".confirm.title", { school: schoolName })}</h1>
    <p className="mt-1 text-sm text-mute">{t(".confirm.origin", { drena: drenaName, inviter: inviter ?? t(`.inviters.${channel}`) })}</p>
    <p className="mt-4 text-sm text-ink">{t(".confirm.description")}</p>
    <div className="mt-6 flex flex-col gap-3">
      <ButtonTo
        action={`/teachers/schools/join/${token}`}
        form={{ id: "join-school-form" }}
        onFailure={onFailure}
        className="inline-flex min-h-tap w-full cursor-pointer items-center justify-center gap-2 rounded-ln bg-brand px-5 font-medium text-on-brand hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {t(".confirm.join")}
      </ButtonTo>
      <Button href={HOME} variant="secondary" full>
        {t(".confirm.cancel")}
      </Button>
    </div>
  </Card>
)
