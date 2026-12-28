import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { HOME_SECTIONS } from "#web/lib/navigation.ts"
import type { Role } from "#web/lib/shell.ts"
import { Card } from "./card.tsx"
import { PageHeader } from "./page-header.tsx"
import { EmptyState, LoadingState } from "./states.tsx"

const t = scope(navigation, "shared.home")

/** `shared/home/_skeleton` : l'accueil d'un rôle avant ses données. */
export const HomeSkeleton = ({ role, firstName }: { role: Role; firstName: string }) => (
  <>
    <PageHeader title={t(".skeleton.greeting", { name: firstName })} subtitle={t(`.skeleton.subtitle.${role}`)} />
    <div className="grid gap-5">
      {HOME_SECTIONS[role].map(({ key, icon }, index) => (
        <Card key={key} title={t.dynamic(`.sections.${key}.title`)} subtitle={t.dynamic(`.sections.${key}.subtitle`)} icon={icon}>
          {index === 0 ? <LoadingState variant="skeleton" /> : <EmptyState title={t.dynamic(`.sections.${key}.empty`)} icon={icon} />}
        </Card>
      ))}
    </div>
  </>
)
