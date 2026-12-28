import type { ReactNode } from "react"
import navigation from "#i18n/generated/shared/navigation.ts"
import billingNav from "#i18n/generated/teams/billing_nav.ts"
import { scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { cx } from "#web/lib/cx.ts"
import {
  accountPanelPath,
  type Destination,
  homePathFor,
  isActive,
  type LearnerRole,
  NAV_GRIDS,
  NAV_STYLES,
  type NavStyle,
  navigationFor,
  ROLE_ACCENTS,
  ROLE_FILL,
  ROLE_INK,
  secondaryNavigationFor,
  studentDetail,
  studentMoreEntries,
  teacherDetail,
} from "#web/lib/navigation.ts"
import { HELP_PATH, SESSION_PATH } from "#web/lib/paths.ts"
import type { ShellUser } from "#web/lib/shell.ts"
import { useCurrentPath, useShell } from "#web/lib/shell-context.tsx"
import { A } from "./a.tsx"
import { AccountPanel, AvatarMenu } from "./account-menu.tsx"
import { Avatar, avatarInitials } from "./avatar.tsx"
import { RoleBadge } from "./badge.tsx"
import { Dropdown, DropdownItem, MenuItems, useMenu } from "./dropdown.tsx"
import { HelpSheet } from "./help-sheet.tsx"
import { Icon } from "./icon.tsx"
import { ThemeSwitch } from "./theme-switch.tsx"

// « Caisse » vit dans le fichier de textes de l'équipe.
const shared = { ...navigation.shared, navigation: { ...navigation.shared.navigation, ...billingNav.shared.navigation } }
const t = scope({ ...navigation, shared }, "shared.navigation")

/** `shared/navigation/link`. */
function NavLink({
  destination,
  style,
  navKey,
  label,
}: {
  destination: Destination
  style: NavStyle
  navKey: string | null
  label?: string
}) {
  const path = useCurrentPath()
  const active = isActive(destination, { navKey, path })
  const styles = NAV_STYLES[style]
  return (
    <A href={destination.href} className={cx(styles.base, active ? styles.active : styles.idle)} aria-current={active ? "page" : undefined}>
      <span className={(active ? styles.iconActive : styles.iconIdle) || undefined}>
        <Icon name={destination.icon} variant={active ? "solid" : "outline"} />
      </span>
      <span>{label ?? t.dynamic(`.${destination.key}`)}</span>
    </A>
  )
}

const HEADER_ROW = "flex h-full items-center justify-between gap-3 px-gutter"
const HOME_LINK = "items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-brand"

function Brand({ href, teacher = false, className, text }: { href: string; teacher?: boolean; className: string; text: string }) {
  const logo = useBrandLogo({ teacher })
  return (
    <A href={href} className={cx(HOME_LINK, className)}>
      <img src={asset(logo)} alt="" className="size-9 rounded-sm" />
      <span className={`font-display ${text} font-medium tracking-tight`}>Lnclass</span>
    </A>
  )
}

/** `shared/navigation/header`. `user` null : l'inscription d'un enseignant ; `homeBand` : la page a son bandeau au téléphone. */
export function Header({ user, homeBand = false, accountMenu }: { user: ShellUser | null; homeBand?: boolean; accountMenu?: ReactNode }) {
  const accent = user && user.role !== "teacher" ? ROLE_ACCENTS[user.role] : undefined
  return (
    <header
      className={cx("sticky top-0 z-40 h-bar border-b border-line bg-paper/90 backdrop-blur", (homeBand || !user) && "max-lg:hidden")}
    >
      {!user || user.role === "teacher" ? (
        <div className={`absolute inset-x-0 top-0 h-1 ${ROLE_FILL} max-lg:hidden`} aria-hidden="true" />
      ) : (
        accent && <div className={`absolute inset-x-0 top-0 h-1 ${accent}`} aria-hidden="true" />
      )}
      {user?.role === "student" ? (
        <div className={`${HEADER_ROW} lg:px-8`}>
          <Brand href="/students" className="flex" text="text-xl" />
          <div className="flex items-center gap-1">
            <HelpSheet triggerIcon="headset" user={user} triggerClassName="font-medium! text-brand-strong!" />
            <AvatarMenu user={user} />
          </div>
        </div>
      ) : !user || user.role === "teacher" ? (
        <div className={`${HEADER_ROW} lg:px-8`}>
          <Brand href={user ? homePathFor(user.role) : "/"} teacher className="hidden lg:order-1 lg:flex" text="text-base" />
          {user && (
            <div className="lg:order-3">
              <AccountPanel user={user} />
            </div>
          )}
          <div className="flex items-center gap-1 lg:order-2 lg:ml-auto">
            {/* À l'inscription, la colonne de la page a sa propre feuille d'aide. */}
            <HelpSheet triggerClassName="lg:text-brand-strong!" user={user} {...(!user && { id: "help-sheet-bar" })} />
          </div>
        </div>
      ) : (
        <StaffHeader user={user} accountMenu={accountMenu} />
      )}
    </header>
  )
}

/** L'équipe et la direction : badge du rôle, thème, menu du compte. */
const StaffHeader = ({ user, accountMenu }: { user: ShellUser; accountMenu: ReactNode }) => (
  <div className={`${HEADER_ROW} max-lg:pr-2 lg:px-8`}>
    <Brand href={homePathFor(user.role)} className="flex" text="text-xl" />
    <div className="flex items-center gap-3">
      <span className="hidden sm:inline-flex">
        <RoleBadge role={user.role} />
      </span>
      {user.role === "school_admin" && <HelpSheet user={user} />}
      <ThemeSwitch variant="icon" wrapper="max-lg:hidden" />
      <Dropdown
        label={t(".header.account")}
        id="account-menu"
        trigger={
          <>
            <Avatar name={user.name} src={user.avatarUrl} size="sm" />
            <span className="hidden text-sm font-medium md:inline">{user.name}</span>
          </>
        }
      >
        <div className="border-b border-line px-3 pt-2 pb-3">
          <p className="truncate font-medium">{user.name}</p>
          {user.detail && <p className="truncate text-xs text-mute">{user.detail}</p>}
        </div>
        <div className="pt-1.5">
          {accountMenu}
          <DropdownItem href="/profile" icon="user-circle">
            {t(".profile")}
          </DropdownItem>
          <DropdownItem href={SESSION_PATH} icon="arrow-right-start-on-rectangle" method="delete" tone="danger">
            {t(".sign_out")}
          </DropdownItem>
        </div>
      </Dropdown>
    </div>
  </div>
)

const SIDE_CARD = "mt-4 rounded-card border border-line bg-white p-2 shadow-card"

/** `shared/navigation/sidebar` : dès lg. */
export function Sidebar({ user, header, navKey }: { user: ShellUser; header: boolean; navKey: string | null }) {
  const shell = useShell()
  const { role } = user
  const style = role === "teacher" ? "sidebar_teacher" : "sidebar"
  const detail =
    role === "teacher"
      ? teacherDetail(user, shell.teacherSchools)
      : role === "student"
        ? (studentDetail(user) ?? t(".sidebar.no_classroom"))
        : user.detail
  const secondary =
    role === "student"
      ? studentMoreEntries(shell).map((entry) => ({ entry, label: t.dynamic(`.more.entries.${entry.key}`) }))
      : secondaryNavigationFor(role, shell).map((entry) => ({ entry, label: undefined }))
  return (
    <aside
      className={cx(
        "fixed",
        header ? "top-bar" : "top-0",
        "bottom-0 left-0 hidden w-rail overflow-y-auto scrollbar-stable border-r border-line bg-paper p-4 lg:block",
      )}
    >
      <div className="flex items-center gap-3 rounded-card border border-line bg-white p-4 shadow-card">
        <Avatar
          name={user.name}
          src={user.avatarUrl}
          tone={role === "teacher" ? "teacher" : undefined}
          toneSeed={role === "student" ? user.publicId : undefined}
        />
        <div className="min-w-0">
          <p className="truncate font-medium">{user.name}</p>
          {detail && <p className="line-clamp-2 text-xs text-mute">{detail}</p>}
        </div>
      </div>
      <nav aria-label={t(".sidebar.label")} className={SIDE_CARD}>
        <ul className="space-y-1">
          {navigationFor(role, shell).map((destination) => (
            <li key={destination.key}>
              <NavLink destination={destination} style={style} navKey={navKey} />
            </li>
          ))}
        </ul>
      </nav>
      {secondary.length > 0 && (
        <nav id="sidebar_secondary" aria-labelledby="sidebar_secondary_title" className={SIDE_CARD}>
          <p id="sidebar_secondary_title" className="px-4 pt-2 pb-1 text-xs font-medium tracking-wider text-mute uppercase">
            {role === "student" ? t(".sidebar.secondary_label.student") : t(".sidebar.secondary_label.team")}
          </p>
          <ul className="space-y-1">
            {secondary.map(({ entry, label }) => (
              <li key={entry.key}>
                {/* « Plus » de l'élève ne suit que l'adresse, jamais la clé de la page. */}
                <NavLink destination={entry} style="sidebar" navKey={label ? null : navKey} {...(label && { label })} />
              </li>
            ))}
          </ul>
        </nav>
      )}
    </aside>
  )
}

/** `shared/navigation/bottom_bar` : l'équipe et la direction, au téléphone. */
export function BottomBar({ user, navKey }: { user: ShellUser; navKey: string | null }) {
  const shell = useShell()
  const destinations = navigationFor(user.role, shell)
  const secondary = secondaryNavigationFor(user.role, shell)
  return (
    <nav
      aria-label={t(".bottom_bar.label")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-safe backdrop-blur lg:hidden"
    >
      <ul className={cx("mx-auto grid max-w-lg gap-1 px-2 pt-1", NAV_GRIDS[destinations.length + (secondary.length > 0 ? 1 : 0)])}>
        {destinations.map((destination) => (
          <li key={destination.key}>
            <NavLink destination={destination} style="bottom" navKey={navKey} />
          </li>
        ))}
        {secondary.length > 0 && (
          <li>
            <MoreMenu entries={secondary} navKey={navKey} />
          </li>
        )}
      </ul>
    </nav>
  )
}

/** `shared/navigation/more_menu` : le reste des destinations de l'équipe. */
function MoreMenu({ entries, navKey }: { entries: readonly Destination[]; navKey: string | null }) {
  const menu = useMenu()
  const path = useCurrentPath()
  const active = entries.some((entry) => isActive(entry, { navKey, path }))
  const styles = NAV_STYLES.bottom
  const labels = entries.map((entry) => t.dynamic(`.${entry.key}`))
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: le clavier du menu est écouté autour du bouton et de sa liste
    <div ref={menu.root} className="relative" onKeyDown={menu.keydown}>
      <button
        ref={menu.button}
        type="button"
        id="bottom_bar_more"
        aria-haspopup="menu"
        aria-expanded={menu.open}
        aria-controls="bottom_bar_more_menu"
        aria-current={active ? "page" : undefined}
        aria-label={t(".bottom_bar.more_label", { entries: labels.join(", ") })}
        onClick={menu.toggle}
        className={cx(styles.base, active ? styles.active : styles.idle, "w-full cursor-pointer")}
      >
        <span className={active ? styles.iconActive : styles.iconIdle}>
          <Icon name="ellipsis-horizontal" variant={active ? "solid" : "outline"} />
        </span>
        <span>{t(".bottom_bar.more")}</span>
      </button>
      <div
        id="bottom_bar_more_menu"
        ref={menu.menu}
        role="menu"
        aria-label={t(".sidebar.secondary_label.team")}
        hidden={!menu.open}
        className="absolute right-0 bottom-full z-50 mb-2 w-56 rounded-ln border border-line bg-white p-1.5 shadow-pop animate-fade-in"
      >
        <MenuItems dismiss={menu.dismiss}>
          {entries.map((entry, index) => (
            <DropdownItem key={entry.key} href={entry.href} icon={entry.icon}>
              {labels[index]}
            </DropdownItem>
          ))}
        </MenuItems>
      </div>
    </div>
  )
}

/** `shared/navigation/home_band` : le bandeau bleu de l'accueil au téléphone, avatar et aide. */
export function HomeBand({ role, user }: { role: LearnerRole; user: ShellUser }) {
  const iconOnly = role === "student"
  return (
    <header
      className={cx(`${role}-band`, ROLE_FILL, ROLE_INK.text, "flex min-h-wave-band items-start justify-between gap-3 px-gutter pt-4")}
    >
      <A
        href={accountPanelPath(role)}
        aria-label={t(".home_band.account", { name: user.name })}
        className={cx("grid size-12 shrink-0 place-items-center rounded-full focus-visible:outline-2", ROLE_INK.outline, "lg:hidden")}
      >
        {user.avatarUrl ? (
          <img src={user.avatarUrl} alt="" loading="lazy" decoding="async" className="size-12 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-white text-sm font-medium text-brand-strong">
            {avatarInitials(user.name)}
          </span>
        )}
      </A>
      <A
        href={HELP_PATH}
        aria-label={iconOnly ? t(".home_band.help") : undefined}
        className={cx(
          "inline-flex min-h-tap items-center gap-2 rounded-full text-sm font-medium focus-visible:outline-2 lg:hidden",
          ROLE_INK.text,
          ROLE_INK.outline,
          iconOnly ? "size-12 justify-center bg-on-brand/20" : "px-3",
        )}
      >
        <Icon name="headset" />
        {!iconOnly && <span>{t(".home_band.help")}</span>}
      </A>
    </header>
  )
}
