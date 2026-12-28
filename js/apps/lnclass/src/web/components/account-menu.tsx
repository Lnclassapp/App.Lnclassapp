import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import components from "#i18n/generated/shared/components.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { closeDialog, openDialog } from "#web/lib/dialog.ts"
import { useFrame } from "#web/lib/frame.ts"
import { ModalContext } from "#web/lib/modal-context.ts"
import {
  type AccountLink,
  accountPanelLinks,
  accountPanelPath,
  isCurrent,
  MAX_TEACHER_MATERIALS,
  MAX_TEACHER_SCHOOLS,
  teacherDetail,
  teacherSubjects,
} from "#web/lib/navigation.ts"
import { SESSION_PATH } from "#web/lib/paths.ts"
import type { ShellUser, TeacherSchool } from "#web/lib/shell.ts"
import { useCurrentPath, useHydrated, useShell, useShellUser } from "#web/lib/shell-context.tsx"
import { useDarkMode } from "#web/lib/theme.ts"
import { A } from "./a.tsx"
import { ButtonTo } from "./action-form.tsx"
import { Avatar } from "./avatar.tsx"
import { Button } from "./button.tsx"
import { Frame } from "./frame.tsx"
import { Icon } from "./icon.tsx"
import { SwitchTrack } from "./theme-switch.tsx"

const t = scope(navigation, "shared.navigation")
const tModal = scope(components, "components.modal")

const FOCUS = "focus-visible:outline-2 focus-visible:outline-brand"
const TEACHER_ROW = `flex min-h-14 w-full items-center gap-4 py-2 text-ink ${FOCUS}`
const STUDENT_ROW = `flex min-h-tap w-full items-center gap-4 rounded-ln py-1 text-ink hover:bg-mist ${FOCUS}`
const DIALOG =
  "m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto p-0 text-ink backdrop:bg-ink/40 motion-safe:open:animate-fade-in lg:ml-auto lg:w-100"

const Pill = ({ size, children }: { size: string; children: ReactNode }) => (
  <span className={`grid ${size} shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong`} aria-hidden="true">
    {children}
  </span>
)

/** « Mode sombre » du menu : le même choix que l'interrupteur, gardé d'accord. */
function DarkModeRow({ pill, className, track, wrapper }: { pill: string; className: string; track?: string; wrapper?: string }) {
  const { dark, toggle } = useDarkMode()
  const hydrated = useHydrated()
  return (
    <div hidden={!hydrated} className={wrapper}>
      <button type="button" role="switch" aria-checked={dark} onClick={toggle} className={cx(className, "group cursor-pointer text-left")}>
        <Pill size={pill}>
          <Icon name="moon" />
        </Pill>
        <span className="flex-1">{t(".account_panel.entries.dark_mode")}</span>
        <SwitchTrack {...(track && { className: track })} />
      </button>
    </div>
  )
}

const SignOut = ({ pill, className }: { pill: string; className: string }) => (
  <ButtonTo action={SESSION_PATH} method="delete" top className={className}>
    <Pill size={pill}>
      <Icon name="arrow-right-start-on-rectangle" />
    </Pill>
    <span>{t(".sign_out")}</span>
  </ButtonTo>
)

/** `shared/navigation/account_panel`, `page: true` : le contenu de « Mon compte » de l'enseignant (`/teachers/menu`). */
export function TeacherAccountMenu({ onOpen }: { onOpen?: (href: string) => void }) {
  const user = useShellUser()
  const { teacherSchools: schools } = useShell()
  const frame = useFrame()
  const detail = teacherDetail(user, schools)
  const used = { materials: teacherSubjects(user).length, schools: schools.length }
  const openInPanel = onOpen ?? frame?.go
  return (
    <div className="space-y-3">
      <section id="account_profile" className="flex items-center gap-4 rounded-card bg-white p-4">
        <Avatar name={user.name} src={user.avatarUrl} size="lg" tone="teacher" />
        <div className="min-w-0">
          {/* Le titre du menu : le panneau y remet le focus quand « ‹ Mon compte » le ramène. */}
          <p className="truncate font-display text-lg font-medium text-ink" data-panel-focus-title="">
            {user.name}
          </p>
          {detail && <p className="truncate text-sm text-mute">{detail}</p>}
        </div>
      </section>
      {schools.length > 1 && (
        <section id="account_schools" aria-labelledby="account_schools_title">
          <h2 id="account_schools_title" className="px-1 pb-2 text-sm font-medium text-mute">
            {t(".account_panel.schools.current_heading")}
          </h2>
          <ul className="divide-y divide-line overflow-hidden rounded-card bg-white">
            {schools.map((school) => (
              <li key={school.publicId}>
                <SwitchSchool school={school} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <nav aria-label={t(".account_panel.label")} className="overflow-hidden rounded-card bg-white">
        <ul className="divide-y divide-line px-4">
          {accountPanelLinks("teacher").map((link, index) => (
            <TeacherLink key={link.href} link={link} used={used} fallback={index === 0 && onOpen !== undefined} openInPanel={openInPanel} />
          ))}
          <li>
            <DarkModeRow pill="size-10" className={TEACHER_ROW} />
          </li>
          <li>
            <SignOut pill="size-10" className={cx(TEACHER_ROW, "cursor-pointer text-brand-strong")} />
          </li>
        </ul>
      </nav>
    </div>
  )
}

const SwitchSchool = ({ school }: { school: TeacherSchool }) => (
  <ButtonTo
    action="/teachers/current-school"
    method="patch"
    body={{ school_public_id: school.publicId }}
    form={{ id: `switch-school-${school.publicId}` }}
    top
    disabled={school.current}
    title={school.name}
    aria-current={school.current ? "true" : undefined}
    aria-label={
      school.current
        ? t(".account_panel.schools.current", { school: school.name })
        : t(".account_panel.schools.switch", { school: school.name })
    }
    className={cx(
      "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-ink",
      school.current ? "cursor-default" : "cursor-pointer hover:bg-mist",
    )}
  >
    <span
      className={cx(
        "grid size-5 shrink-0 place-items-center rounded-full border-2",
        school.current ? "border-brand-strong" : "border-line-strong",
      )}
      aria-hidden="true"
    >
      {school.current && <span className="size-2.5 rounded-full bg-brand" />}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-medium">{school.sigle?.trim() || school.name}</span>
      {school.sigle?.trim() && <span className="block truncate text-sm text-mute">{school.name}</span>}
    </span>
  </ButtonTo>
)

type Used = { materials: number; schools: number }
type TeacherLinkProps = { link: AccountLink; used: Used; fallback: boolean; openInPanel: ((href: string) => void) | undefined }

/**
 * À 3 sur 3, l'entrée reste active : elle mène à l'écran de retrait. Dans le panneau, sous lg, c'est une page entière ;
 * dès lg, l'écran s'ouvre dans le panneau, sans quitter la page en dessous (CA-H7).
 */
function TeacherLink({ link: { cap, fullHref, href, icon, label }, used, fallback, openInPanel }: TeacherLinkProps) {
  const path = useCurrentPath()
  const max = { materials: MAX_TEACHER_MATERIALS, schools: MAX_TEACHER_SCHOOLS }
  const full = cap !== undefined && used[cap] >= max[cap]
  const target = full && fullHref ? fullHref : href
  const variants = full && openInPanel ? ["lg:hidden", "max-lg:hidden"] : [undefined]
  return variants.map((className) => (
    <li key={className ?? "seul"} className={className}>
      <A
        href={target}
        top
        className={TEACHER_ROW}
        aria-current={isCurrent(href, path) ? "page" : undefined}
        data-autofocus-fallback={fallback ? "" : undefined}
        onClick={(event) => {
          if (className !== "max-lg:hidden") return
          event.preventDefault()
          openInPanel?.(target)
        }}
      >
        <span
          className={cx(
            "grid size-10 shrink-0 place-items-center rounded-full",
            full ? "bg-mist text-mute" : "bg-brand-soft text-brand-strong",
          )}
          aria-hidden="true"
        >
          <Icon name={icon} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cx("block", full && "text-mute")}>{label}</span>
          {cap && (
            <span className="block text-sm text-mute">
              {t(full ? `.account_panel.counter.full.${cap}` : ".account_panel.counter.under", { used: used[cap], max: max[cap] })}
            </span>
          )}
        </span>
        <Icon name="chevron-right" variant="mini" className="shrink-0 text-mute" />
      </A>
    </li>
  ))
}

/** `shared/navigation/avatar_menu`, `page: true` : le contenu de « Mon compte » de l'élève (`/students/menu`). */
export function StudentAccountMenu({ inDialog = false }: { inDialog?: boolean }) {
  const user = useShellUser()
  const path = useCurrentPath()
  const [profile, ...others] = accountPanelLinks("student")
  const school = {
    label: t(".account_panel.entries.school"),
    href: "/students/school",
    icon: "building-office-2",
    desktopOnly: true,
  } as const
  const links = [...(profile ? [profile] : []), school, ...others]
  return (
    <>
      <div className="flex items-center gap-4 border-b border-line pb-4">
        <Avatar name={user.name} src={user.avatarUrl} size="lg" toneSeed={user.publicId} />
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-medium text-ink">{user.name}</p>
          {user.detail && <p className="truncate text-sm text-mute lg:hidden">{user.detail}</p>}
        </div>
      </div>
      <nav aria-label={t(".account_panel.label")} className="py-2">
        <ul>
          {links.map((link, index) => (
            <li key={link.href} className={"desktopOnly" in link ? "hidden lg:block" : undefined}>
              <A
                href={link.href}
                className={STUDENT_ROW}
                aria-current={isCurrent(link.href, path) ? "page" : undefined}
                data-autofocus-fallback={index === 0 && inDialog ? "" : undefined}
              >
                <Pill size="size-9">
                  <Icon name={link.icon} />
                </Pill>
                <span>{link.label}</span>
              </A>
            </li>
          ))}
        </ul>
      </nav>
      <DarkModeRow pill="size-9" className={STUDENT_ROW} track="mr-3" wrapper="border-t border-line py-2" />
      <div className="border-t border-line pt-2">
        <SignOut pill="size-9" className={cx(STUDENT_ROW, "cursor-pointer")} />
      </div>
    </>
  )
}

/** Le panneau : plein écran au téléphone ; dès lg, 400 px collés à droite, sur le voile qui le ferme. */
function PanelDialog({
  id,
  tone,
  titleSize,
  onClose,
  children,
}: {
  id: string
  tone: string
  titleSize: string
  onClose?: () => void
  children: ReactNode
}) {
  const titleId = id === "avatar-menu" ? "avatar-menu-title" : `${id}_title`
  const modal = useMemo(() => ({ close: () => closeDialog(id) }), [id])
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: au clavier, Échap ferme déjà le panneau
    <dialog
      id={id}
      aria-labelledby={titleId}
      onClose={(event) => event.target === event.currentTarget && onClose?.()}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      className={cx(DIALOG, tone)}
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col px-gutter pb-6">
        <div className="flex items-center justify-between gap-4 py-3">
          <h2 id={titleId} className={`font-display ${titleSize} font-medium`}>
            {t(".account_panel.title")}
          </h2>
          <button type="button" onClick={() => closeDialog(id)} aria-label={tModal(".close")} className="ui-icon-button -mr-2 shrink-0">
            <Icon name="x-mark" />
          </button>
        </div>
        <ModalContext value={modal}>{children}</ModalContext>
      </div>
    </dialog>
  )
}

/** `shared/navigation/avatar_menu` : l'avatar de l'élève ouvre « Mon compte ». */
export const AvatarMenu = ({ user }: { user: ShellUser }) => (
  <div>
    <button
      type="button"
      id="avatar-menu-button"
      aria-haspopup="dialog"
      aria-controls="avatar-menu"
      aria-label={t(".avatar_menu.open", { name: user.name })}
      onClick={() => openDialog("avatar-menu")}
      className="grid size-tap cursor-pointer place-items-center rounded-full transition hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-brand"
    >
      <Avatar name={user.name} src={user.avatarUrl} size="sm" addPhoto toneSeed={user.publicId} />
    </button>
    <PanelDialog id="avatar-menu" tone="bg-white" titleSize="text-xl">
      <StudentAccountMenu inDialog />
    </PanelDialog>
  </div>
)

/** `shared/navigation/account_panel` : l'avatar de l'enseignant, et le panneau où s'ouvrent ses matières et ses établissements. */
export function AccountPanel({ user }: { user: ShellUser }) {
  const [opened, setOpened] = useState<{ src: string; key: number } | null>(null)
  const open = (href: string) => setOpened((before) => ({ src: href, key: (before?.key ?? 0) + 1 }))
  return (
    <div>
      <Button
        variant="ghost"
        href={accountPanelPath("teacher")}
        className="gap-2.5 pr-2 pl-0"
        aria-haspopup="dialog"
        aria-controls="account_panel"
        onClick={(event) => {
          event.preventDefault()
          openDialog("account_panel")
        }}
      >
        <span className="flex items-center gap-2.5" aria-hidden="true">
          <span className="lg:hidden">
            <Avatar name={user.name} src={user.avatarUrl} size="sm" />
          </span>
          <span className="hidden lg:inline">
            <Avatar name={user.name} src={user.avatarUrl} size="md" />
          </span>
          <span className="hidden text-sm font-medium md:inline lg:hidden">{user.name}</span>
        </span>
        <span className="sr-only">{t(".account_panel.open")}</span>
      </Button>
      <PanelDialog id="account_panel" tone="bg-mist" titleSize="text-base">
        {opened ? <PanelFrame key={opened.key} src={opened.src} onClose={() => setOpened(null)} /> : <TeacherAccountMenu onOpen={open} />}
      </PanelDialog>
    </div>
  )
}

const PANEL_PATHS = ["/teachers/menu", "/profile/materials", "/teachers/schools"]

/** Un écran de retrait dans le panneau : le focus va à son titre ; une coupure se dit sur place. */
function PanelFrame({ src, onClose }: { src: string; onClose: () => void }) {
  const [failed, setFailed] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const message = useRef<HTMLParagraphElement>(null)
  const focusTitle = useCallback(() => {
    setFailed(false)
    const title = root.current?.querySelector<HTMLElement>("[data-panel-focus-title]") ?? root.current?.querySelector<HTMLElement>("h1, h2")
    if (!title) return
    if (!title.hasAttribute("tabindex")) title.tabIndex = -1
    title.classList.add("outline-none")
    title.focus()
  }, [])
  const requestFailed = () => {
    for (const dialog of root.current?.querySelectorAll<HTMLDialogElement>("dialog[open]") ?? []) dialog.close()
    setFailed(true)
  }
  useEffect(() => {
    if (failed) message.current?.scrollIntoView({ block: "nearest" })
  }, [failed])
  return (
    <div ref={root}>
      {failed && (
        <p ref={message} role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
          {t(".account_panel.request_failed")}
        </p>
      )}
      <Frame
        src={src}
        keeps={(href) => PANEL_PATHS.includes(href.split("?")[0] ?? "")}
        onClose={onClose}
        onLoad={focusTitle}
        onOffline={requestFailed}
      />
    </div>
  )
}
