import type { ReactNode, RefObject } from "react"
import type { TeacherRegistrationForm as FormModel, TeacherRegistrationModel } from "#contracts/identity/teacher-registrations.ts"
import texts from "#i18n/generated/identity/teacher_registrations.ts"
import auth from "#i18n/generated/shared/auth.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { HelpSheet } from "#web/components/help-sheet.tsx"
import { Header } from "#web/components/navigation.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { Application } from "#web/layouts/application.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { ROLE_FILL, ROLE_INK } from "#web/lib/navigation.ts"
import { SIGN_IN_PATH } from "#web/lib/paths.ts"
import { SignupProgress } from "../../classroom/signup-parts.tsx"
import { useSignupSteps } from "../../classroom/use-signup-steps.ts"
import { useRefusedScreen } from "../use-refused-screen.ts"
import { TeacherRegistrationForm } from "./form.tsx"

const t = scope(texts, "identity.teacher_registrations.new")
const LOGO_HOME = auth.shared.auth_welcome.logo_home

/** L'étape de chaque champ, pour rouvrir la première qui porte une erreur ; tout autre champ est à l'étape 3. */
const STEP_OF: Readonly<Record<string, number | null>> = { base: null, contact: 1, invite_token: 1, pin: 2 }
const stepOf = (name: string): number | null => (Object.hasOwn(STEP_OF, name) ? (STEP_OF[name] ?? null) : 3)

/** L'inscription enseignant en trois étapes ; après l'entrée, le numéro est connu et l'étape 1 n'existe pas. */
export function NewTeacherRegistration({ model: loaded }: { model: TeacherRegistrationModel }) {
  const { model, version, onFailure } = useRefusedScreen(loaded)
  if (model.stage === "registration") return <Signup key={version} model={model} onFailure={onFailure} />
  // Le lien ouvert trop souvent : rien n'est révélé, ni l'établissement ni la raison.
  return (
    <Page>
      <div className="mt-6">
        <ErrorState title={t(".rate_limited_title")} message={common.errors.codes.rate_limited} />
      </div>
    </Page>
  )
}

function Signup({ model, onFailure }: { model: FormModel; onFailure: ReturnType<typeof useRefusedScreen>["onFailure"] }) {
  const floor = model.entryContact === null ? 1 : 2
  const failed = Object.keys(model.errors).flatMap((name) => stepOf(name) ?? [])
  const start = Math.max(failed.length > 0 ? Math.min(...failed) : floor, floor)
  const steps = useSignupSteps({ start, floor, total: 3, announce: (n, title) => t(".step_announce", { n, title }) })
  return (
    <Page root={steps.root}>
      <SignupProgress steps={steps} back={t(".back")} counter={t(".step_counter", { n: steps.step })} />
      <div id="signup-welcome" className="mb-4 space-y-3" hidden={!steps.isFirst}>
        <section aria-label="Lnclass" className="rounded-card bg-brand p-5 text-on-brand lg:hidden">
          <p className="text-lg font-medium">{t(".welcome")}</p>
          <p className="mt-2 text-sm leading-relaxed">{t(".welcome_hint")}</p>
        </section>
        <h1 className="pt-1 text-xl font-medium text-ink">{t(".title")}</h1>
      </div>
      <TeacherRegistrationForm model={model} steps={steps} start={start} onFailure={onFailure} />
      <p id="signup-signin" className="mt-6 text-center text-sm text-mute" hidden={!steps.isFirst}>
        {t(".have_account")}{" "}
        <A
          href={SIGN_IN_PATH}
          className="inline-flex min-h-tap items-center font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".sign_in")}
        </A>
      </p>
    </Page>
  )
}

/** Dès lg : la barre du haut, puis le panneau de couleur, le même à toutes les étapes, à gauche des étapes. */
function Page({ root, children }: { root?: RefObject<HTMLElement | null>; children: ReactNode }) {
  const logo = asset(useBrandLogo({ teacher: true }))
  return (
    <Application title={t(".page_title")}>
      <div className="flex min-h-dvh flex-col">
        <Header user={null} />
        <main id="teacher-signup" ref={root} className="w-full flex-1 lg:grid lg:grid-cols-2">
          <aside
            id="signup-panel"
            className={`${ROLE_FILL} ${ROLE_INK.text} hidden flex-col items-center justify-center gap-4 px-gutter text-center lg:flex`}
          >
            <A
              href="/"
              aria-label={LOGO_HOME}
              className={`rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 ${ROLE_INK.outline}`}
            >
              <img src={logo} alt="" className="size-16 rounded-full object-cover ring-3 ring-white" />
            </A>
            <p className="text-xl font-medium">{t(".welcome")}</p>
            <p className="max-w-xs text-base leading-relaxed">{t(".welcome_hint")}</p>
          </aside>
          <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-gutter pb-10 lg:min-h-0">
            <div id="signup-header" className="flex min-h-bar items-center justify-between lg:hidden">
              <A
                href="/"
                aria-label={LOGO_HOME}
                className="flex min-h-tap items-center rounded-card lg:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                <img src={logo} alt="" className="size-8 rounded-ln object-cover" />
              </A>
              <div id="auth-help">
                <HelpSheet triggerIcon="headset" triggerClassName="font-medium! text-brand-strong!" />
              </div>
            </div>
            {children}
          </div>
        </main>
      </div>
    </Application>
  )
}
