import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import texts from "#i18n/generated/identity/pending_accounts.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { EmptyState, ErrorState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { SESSION_PATH } from "#web/lib/paths.ts"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { JoinFields } from "../../school/teacher-schools/join-fields.tsx"
import { useRefusedScreen } from "../use-refused-screen.ts"

const t = scope(texts, "identity.pending_accounts.show")

/** Le compte sans accueil : un écran de sortie, sans redirection, avec ce que la personne peut faire en attendant. */
export function PendingAccount({ model: loaded }: { model: PendingAccountModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  return (
    <Shell title={t(".page_title")}>
      <div id="pending_account">
        {model.stage === "school_join" ? (
          <SchoolJoin key={version} model={model} onFailure={onFailure} />
        ) : model.stage === "join_request" ? (
          <EmptyState
            title={t(`.join_request.${model.status}.title`)}
            description={t(`.join_request.${model.status}.description`, { school: model.schoolName })}
            icon={model.status === "rejected" ? "no-symbol" : "clock"}
            heading="h1"
          >
            <SignOut />
          </EmptyState>
        ) : (
          <Waiting who={model.who} />
        )}
      </div>
    </Shell>
  )
}

const SignOut = ({ full = false }: { full?: boolean }) => (
  <Button href={SESSION_PATH} method="delete" variant="secondary" full={full}>
    {t(".sign_out")}
  </Button>
)

const Waiting = ({ who }: { who: Extract<PendingAccountModel, { stage: "waiting" }>["who"] }) => (
  <EmptyState title={t(`.${who}.title`)} description={t(`.${who}.description`)} icon="clock" heading="h1">
    {(who === "student" || who === "former_student") && (
      <Button href="/students/classroom/new" icon="academic-cap">
        {t(".student.join")}
      </Button>
    )}
    {who === "former_student" && (
      <Button href="/students/archive" variant="secondary" icon="archive-box">
        {t(".student.archive")}
      </Button>
    )}
    <SignOut />
  </EmptyState>
)

type SchoolJoinProps = {
  model: Extract<PendingAccountModel, { stage: "school_join" }>
  onFailure: NonNullable<ActionOptions<unknown>["onFailure"]>
}

/** L'enseignant sans établissement : son refus éventuel, puis l'établissement cherché, sans code. */
const SchoolJoin = ({ model: { rejectedBy, search, errors }, onFailure }: SchoolJoinProps) => (
  <div className="flex flex-col gap-6">
    {rejectedBy !== null && (
      <div id="join_request_rejected" className="rounded-card border border-line bg-white/60 p-4 text-sm">
        <p className="font-medium text-ink">{t(".join_request.rejected.title")}</p>
        <p className="mt-1 text-mute">{t(".join_request.rejected.description", { school: rejectedBy })}</p>
      </div>
    )}
    <EmptyState title={t(".no_school.title")} description={t(".no_school.description")} icon="building-library" heading="h1" />
    {search === null ? (
      <ErrorState title={t(".rate_limited.title")} message={t(".rate_limited.message")} />
    ) : (
      <JoinFields
        getUrl="/account/pending"
        postUrl="/account/pending/school"
        submitLabel={t(".join")}
        search={search}
        errors={errors}
        onFailure={onFailure}
      />
    )}
    <SignOut full />
  </div>
)
