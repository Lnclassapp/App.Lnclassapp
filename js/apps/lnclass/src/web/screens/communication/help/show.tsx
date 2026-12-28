import type { HelpModel } from "#contracts/communication/help.ts"
import help from "#i18n/generated/communication/help.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Application } from "#web/layouts/application.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { homePathFor } from "#web/lib/navigation.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { EntryPage } from "../pages/page.tsx"
import { Questions } from "./questions.tsx"

const t = scope(help, "communication.help.show")

/** /aide : dans le cadre de l'espace connecté, ou en page d'entrée pour un visiteur. */
export const Help = ({ inShell }: HelpModel) =>
  inShell ? (
    <MemberHelp />
  ) : (
    <Application title={t(".page_title")}>
      <EntryPage title={t(".title")} width="max-w-xl">
        <Questions />
      </EntryPage>
    </Application>
  )

const MemberHelp = () => (
  <Shell title={t(".page_title")}>
    <div className="max-w-2xl">
      <PageHeader title={t(".title")} back={{ label: t(".back"), href: homePathFor(useShellUser().role) }} />
      <Card padding="lg">
        <Questions />
      </Card>
    </div>
  </Shell>
)
