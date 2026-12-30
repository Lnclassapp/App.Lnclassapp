import design from "#i18n/generated/design/index.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { HomeSkeleton } from "#web/components/home-skeleton.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { navigationFor } from "#web/lib/navigation.ts"
import { EMPTY_SHELL, firstName, type Role, type ShellUser } from "#web/lib/shell.ts"
import { ShellContext, useCurrentPath, useThemePreference } from "#web/lib/shell-context.tsx"

const t = scope(design, "design.shell")
const roles = scope(navigation, "shared.roles")

/** `design/shell` : le cadre et l'accueil d'un rôle, avec une personne fictive. */
export function DesignShell({ role }: { role: Role }) {
  const page = { theme: useThemePreference(), path: useCurrentPath() }
  const user: ShellUser = { name: t(`.names.${role}`), role, detail: t(`.details.${role}`), avatarUrl: null, publicId: null, about: null }
  return (
    <ShellContext value={{ ...page, shell: { ...EMPTY_SHELL, user } }}>
      <Shell title={t(".title", { role: roles(`.${role}`) })} navKey={navigationFor(role, EMPTY_SHELL)[0]?.key ?? null}>
        <HomeSkeleton role={role} firstName={firstName(user)} />
      </Shell>
    </ShellContext>
  )
}
