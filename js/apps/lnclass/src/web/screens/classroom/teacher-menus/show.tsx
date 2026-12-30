import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { TeacherAccountMenu } from "#web/components/account-menu.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"

const t = scope(navigation, "shared.navigation")

/** « Mon compte » en page ; « ‹ Mon compte » ramène le seul menu dans le panneau de l'en-tête. */
export function TeacherMenu() {
  if (useFrame()) return <TeacherAccountMenu />
  return (
    <Shell title={t(".account_panel.title")} wave>
      <div className="min-h-dvh min-w-0 bg-mist pb-12 lg:min-h-screen">
        <div className="mx-auto w-full max-w-md px-gutter pt-4 lg:max-w-lg lg:px-8 lg:pt-8">
          <PageHeader title={t(".account_panel.title")} back={{ label: t(".home"), href: "/teachers" }} />
          <div id="teacher_menu">
            <TeacherAccountMenu />
          </div>
        </div>
      </div>
    </Shell>
  )
}
