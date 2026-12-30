import type { JoinModel, JoinPageModel } from "#contracts/classroom/joins.ts"
import joins from "#i18n/generated/classroom/joins.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { Application } from "#web/layouts/application.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { StudentEntry } from "../../identity/student-entries/new.tsx"
import { useRefusedScreen } from "../../identity/use-refused-screen.ts"
import { SignupRefusal } from "../signup-parts.tsx"
import { NewStudentRegistration } from "../student-registrations/new.tsx"
import { ClassroomPreview } from "./classroom-preview.tsx"

const t = scope(joins, "classroom.joins.new")
const codes = scope(common, "errors.codes")

/** /c/<jeton> : l'entrée, puis l'inscription pour un visiteur ; la carte du lien pour un élève sans classe ou une classe complète. */
export function JoinPage({ model }: { model: JoinPageModel }) {
  if (model.stage === "registration") return <NewStudentRegistration model={model} />
  if (model.stage === "join") return <JoinClassroom model={model} />
  return <StudentEntry model={model} />
}

function JoinClassroom({ model: loaded }: { model: JoinModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  const { isStudent, linkToken, preview, errors } = model
  const logo = asset(useBrandLogo())
  const logoLink = (className: string, size: string) => (
    <A
      href="/"
      aria-label={t(".logo_home")}
      className={`mx-auto ${className} flex w-fit min-h-tap items-center rounded-card focus-visible:outline-2 focus-visible:outline-brand`}
    >
      <img src={logo} alt="" className={`${size} rounded-card object-cover shadow-card`} />
    </A>
  )
  return (
    <Application title={t(".page_title")}>
      <main className="grid min-h-dvh bg-paper md:grid-cols-2 lg:flex">
        <section className="hidden items-center justify-center bg-brand-soft p-10 md:flex lg:w-90 lg:shrink-0 lg:bg-brand">
          <div className="max-w-sm text-center">
            {logoLink("mb-6", "size-16")}
            <p className="mb-3 text-2xl font-medium text-ink lg:text-on-brand">{t(".welcome")}</p>
            <p className="text-sm leading-relaxed text-mute lg:text-on-brand">{t(".welcome_hint")}</p>
          </div>
        </section>

        <section className="flex flex-col items-center justify-center px-gutter py-10 lg:flex-1">
          <div className="mb-8 text-center md:hidden">
            {logoLink("mb-3", "size-14")}
            <p className="text-sm text-mute">{t(".welcome_hint")}</p>
          </div>
          <div className="w-full max-w-md">
            {preview === null ? (
              <ErrorState title={t(".rate_limited_title")} message={codes(".rate_limited")} />
            ) : (
              <Card padding="lg">
                <div className="mb-6 flex flex-wrap items-center justify-center gap-x-1">
                  <h1 className="text-xl font-medium text-ink">{isStudent ? t(".student_title") : t(".title")}</h1>
                  {isStudent && <InfoTip label={t(".student_title")}>{t(".student_info_tip")}</InfoTip>}
                </div>
                <ClassroomPreview preview={preview} />
                {preview.full ? (
                  <div className="mt-6">
                    <SignupRefusal id="classroom-full">{t(".classroom_full")}</SignupRefusal>
                  </div>
                ) : preview.archived ? (
                  <div className="mt-6">
                    <Button href="/students/classroom/new" size="lg" full icon="academic-cap" id="choose-classroom">
                      {t(".choose_classroom")}
                    </Button>
                  </div>
                ) : (
                  isStudent && (
                    <ActionForm key={version} action={`/c/${linkToken}`} id="join-form" className="mt-6 space-y-5" onFailure={onFailure}>
                      {errors.base && errors.base.length > 0 && (
                        <SignupRefusal id="join-refusal" focused>
                          {toSentence(errors.base)}
                        </SignupRefusal>
                      )}
                      <Button type="submit" size="lg" full icon="academic-cap">
                        {t(".join_as_student")}
                      </Button>
                    </ActionForm>
                  )
                )}
              </Card>
            )}
          </div>
        </section>
      </main>
    </Application>
  )
}
