import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import auth from "#i18n/generated/shared/auth.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { HelpSheet } from "#web/components/help-sheet.tsx"
import { Application } from "#web/layouts/application.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { cx } from "#web/lib/cx.ts"
import { SIGN_IN_PATH } from "#web/lib/paths.ts"
import { useRefusedScreen } from "../../identity/use-refused-screen.ts"
import { SignupProgress } from "../signup-parts.tsx"
import { type SignupSteps, useSignupSteps } from "../use-signup-steps.ts"
import { otherClassroomPath, StudentRegistrationForm } from "./form.tsx"

const t = scope(studentRegistrations, "classroom.student_registrations.new")
const form = scope(studentRegistrations, "classroom.student_registrations.form")
const PANEL_LINK = "inline-flex min-h-tap items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-on-brand"

/** L'étape de chaque champ, pour rouvrir la première qui porte une erreur. */
const STEP_OF: Readonly<Record<string, number>> = {
  join_code: 1,
  classroom_public_id: 1,
  drena_public_id: 1,
  school_public_id: 1,
  level_slug: 1,
  link_token: 1,
  last_name: 2,
  first_name: 2,
  gender: 2,
  contact: 2,
  pin: 3,
  pin_confirmation: 3,
}

/** L'inscription élève : 1 Ta classe, 2 Toi, 3 Ton code secret. Un lien valable ouvre l'étape 2 ; après l'entrée, deux étapes. */
export function NewStudentRegistration({ model: loaded }: { model: StudentRegistrationModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  return <Signup key={version} model={model} onFailure={onFailure} />
}

type SignupProps = { model: StudentRegistrationModel; onFailure: ReturnType<typeof useRefusedScreen>["onFailure"] }

function Signup({ model, onFailure }: SignupProps) {
  const { isEntry, link, errors } = model
  const total = isEntry ? 2 : 3
  const floor = link ? 2 : 1
  const failed = Object.keys(errors).flatMap((name) => STEP_OF[name] ?? [])
  const start = failed.length > 0 ? Math.max(Math.min(...failed), floor) : floor
  const steps = useSignupSteps({
    start,
    floor,
    total,
    announce: (n, title) => form(isEntry ? ".step_announce_entry" : ".step_announce", { n, title }),
  })
  const logo = asset(useBrandLogo())
  return (
    <Application title={t(".page_title")}>
      <main
        id="student-signup"
        ref={steps.root}
        className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-gutter pb-10 lg:max-w-240 lg:px-8"
      >
        <div id="signup-header" className="flex min-h-bar items-center justify-between">
          <A
            href="/"
            aria-label={auth.shared.auth_welcome.logo_home}
            className="flex min-h-tap items-center rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            <img src={logo} alt="" className="size-9 rounded-ln object-cover" />
          </A>
          <div id="auth-help">
            <HelpSheet triggerIcon="headset" triggerClassName="font-medium! text-brand-strong!" />
          </div>
        </div>

        <div className="flex flex-1 flex-col lg:mt-8 lg:flex-row lg:gap-10">
          <Panel model={model} steps={steps} />
          <div className="flex flex-1 flex-col lg:max-w-110 lg:pt-2">
            <SignupProgress
              steps={steps}
              back={form(".back")}
              counter={form(isEntry ? ".step_counter_entry" : ".step_counter", { n: steps.step })}
              className="lg:hidden"
            />
            <div id="signup-welcome" className="mb-4 space-y-3 lg:hidden" hidden={!steps.isFirst}>
              <section aria-label="Lnclass" className="rounded-card bg-brand p-5 text-on-brand">
                <p className="text-lg font-medium">{t(".welcome")}</p>
                <p className="mt-2 text-sm leading-relaxed">{t(".welcome_hint")}</p>
              </section>
              <h1 className="pt-1 text-xl font-medium text-ink">{t(".title")}</h1>
            </div>
            <StudentRegistrationForm model={model} steps={steps} start={start} onFailure={onFailure} />
            {!isEntry && (
              <p id="signup-signin" className="mt-6 text-center text-sm text-mute lg:hidden" hidden={!steps.isFirst}>
                {t(".have_account")}{" "}
                <A
                  href={SIGN_IN_PATH}
                  className="inline-flex min-h-tap items-center font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {t(".sign_in")}
                </A>
              </p>
            )}
          </div>
        </div>
      </main>
    </Application>
  )
}

/** Le panneau d'ordinateur, le même à toutes les étapes : il marque l'étape en cours et porte la classe trouvée, sous l'étape 1. */
function Panel({ model: { isEntry, link, recap }, steps }: { model: StudentRegistrationModel; steps: SignupSteps }) {
  return (
    <section
      id="signup-panel"
      aria-label="Lnclass"
      className="hidden min-h-135 flex-col rounded-card bg-brand p-8 text-on-brand lg:flex lg:w-90 lg:shrink-0"
    >
      <h1 className="text-lg font-medium">{t(".welcome")}</h1>
      <p className="mt-2 text-meta text-on-brand">{t(".panel_hint")}</p>
      <ol id="signup-panel-steps" aria-label={t(".panel_steps")} className="mt-10 space-y-4">
        {([".classroom", ".you", ".security"] as const).slice(0, steps.total).map((key, index) => {
          const number = index + 1
          const done = number < steps.step
          const active = number === steps.step
          return (
            <li key={key} data-step={number} aria-current={active ? "step" : undefined}>
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className={cx(
                    "grid size-7 shrink-0 place-items-center rounded-full text-meta",
                    done || active ? "bg-white text-brand-strong" : "border border-on-brand",
                  )}
                >
                  {done ? "✓" : number}
                </span>
                <span className={active ? "text-base font-medium" : "text-sm"}>{form(key)}</span>
                <span className="sr-only" hidden={!done}>
                  {t(".panel_step_done")}
                </span>
              </div>
              {number === 1 && (
                <div id="signup-panel-recap" hidden={!recap || steps.recapHidden} className="mt-1 ml-10 text-meta">
                  <p>
                    {recap?.classroomName} · {recap?.schoolName}
                  </p>
                  <A
                    href={otherClassroomPath(isEntry)}
                    id="panel-other-classroom"
                    preload={false}
                    onClick={link ? undefined : steps.restart}
                    className={PANEL_LINK}
                  >
                    {form(".other_classroom")}
                    <span aria-hidden="true">&nbsp;›</span>
                  </A>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <p className="mt-auto pt-8 text-sm" hidden={isEntry}>
        {t(".have_account")}{" "}
        <A href={SIGN_IN_PATH} className={PANEL_LINK}>
          {t(".sign_in")}
        </A>
      </p>
    </section>
  )
}
