import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { StudentAccountMenu } from "#web/components/account-menu.tsx"
import { Card } from "#web/components/card.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"

const t = scope(navigation, "shared.navigation.account_panel")

/** « Mon compte » en page : la coque Android et le bandeau de l'accueil y mènent. */
export const StudentMenu = () => (
  <Shell title={t(".title")}>
    <PageHeader title={t(".title")} />
    <Card id="student_menu" className="max-w-md">
      <StudentAccountMenu />
    </Card>
  </Shell>
)
