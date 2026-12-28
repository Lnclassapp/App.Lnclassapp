import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import type { IconName } from "#web/components/icon-names.gen.ts"
import type { Role, ShellModel, ShellUser } from "./shell.ts"

const t = scope(navigation, "shared.navigation")

export type Destination = { key: string; href: string; icon: IconName }
const to = (key: string, href: string, icon: IconName): Destination => ({ key, href, icon })

const DESTINATIONS: Record<Role, readonly [Destination, ...Destination[]]> = {
  student: [
    to("home", "/students", "home"),
    to("courses", "/courses", "book-open"),
    to("classroom", "/students/classroom", "academic-cap"),
  ],
  teacher: [
    to("home", "/teachers", "home"),
    to("classrooms", "/teachers/classrooms", "user-group"),
    to("courses", "/courses", "book-open"),
  ],
  team: [
    to("home", "/teams", "home"),
    to("courses", "/courses", "book-open"),
    to("schools", "/teams/schools", "building-library"),
    to("dashboard", "/teams/dashboard", "chart-bar"),
  ],
  school_admin: [
    to("home", "/school-admin/classrooms", "home"),
    to("teachers", "/school-admin/teachers", "user-group"),
    to("school", "/school-admin/school", "building-library"),
    to("announcements", "/announcements", "megaphone"),
  ],
}
const TEAM_SECONDARY = [
  to("referential", "/teams/referential", "squares-2x2"),
  to("imports", "/teams/imports", "arrow-up-tray"),
  to("billing", "/teams/caisse", "banknotes"),
  to("push_settings", "/teams/notifications", "bell"),
]
const FOLLOW_UPS = to("follow_ups", "/teams/follow-ups", "bell-alert")
const TEAM_ANNOUNCEMENTS = to("announcements", "/announcements/mine", "megaphone")
const STUDY_ROOM = to("study_room", "/salle-de-revision", "light-bulb")

export type MoreEntry = Destination & { tint: string }
/** « Plus » de l'élève : l'abonnement disparaît tant que la bêta est ouverte. */
export function studentMoreEntries({ billingBeta }: Pick<ShellModel, "billingBeta">): MoreEntry[] {
  const sheets: MoreEntry = { ...to("revision_sheets", "/student/fiches", "book-open"), tint: "bg-tint-indigo" }
  return billingBeta ? [sheets] : [{ ...to("subscribe", "/abonnement", "credit-card"), tint: "bg-tint-indigo" }, sheets]
}

export const navigationFor = (role: Role, { studyRoom }: Pick<ShellModel, "studyRoom">): Destination[] =>
  studyRoom && (role === "student" || role === "teacher") ? [...DESTINATIONS[role], STUDY_ROOM] : [...DESTINATIONS[role]]

export const secondaryNavigationFor = (role: Role, { crm }: Pick<ShellModel, "crm">): Destination[] =>
  role === "team" ? [...TEAM_SECONDARY, ...(crm ? [FOLLOW_UPS] : []), TEAM_ANNOUNCEMENTS] : []

export const homePathFor = (role: Role): string => DESTINATIONS[role][0].href
/** L'élève et l'enseignant n'ont pas de barre du bas. */
export const hasBottomBar = (role: Role): boolean => role !== "student" && role !== "teacher"

/** `current_page?` : même chemin, la recherche ne compte pas. */
export const isCurrent = (href: string, path: string): boolean => href.replace(/(?<=.)\/$/, "") === path.replace(/(?<=.)\/$/, "")
export const isActive = ({ key, href }: Destination, { navKey, path }: { navKey: string | null; path: string }): boolean =>
  navKey === key || isCurrent(href, path)

const filled = (parts: readonly (string | null | undefined)[]): string => parts.filter((part) => part?.trim()).join(" · ")

export const teacherSubjects = (user: ShellUser): string[] =>
  user.about?.materialNames ?? (user.about?.material || "").split(", ").filter(Boolean)

/** « Maths · PC · sigle ». */
export function teacherDetail(user: ShellUser, schools: ShellModel["teacherSchools"]): string {
  const current = schools.find((school) => school.current)
  return filled([...teacherSubjects(user), current ? current.sigle?.trim() || current.name : user.about?.school])
}
/** « 3ème B · sigle », ou null sans classe ni établissement. */
export const studentDetail = ({ about }: ShellUser): string | null =>
  filled([about?.classroom, about?.sigle?.trim() || about?.school]) || null

export const MAX_TEACHER_MATERIALS = 3
export const MAX_TEACHER_SCHOOLS = 3

export type AccountLink = { label: string; href: string; icon: IconName; cap?: "materials" | "schools"; fullHref?: string }
const accountLink = (label: string, href: string, icon: IconName): AccountLink => ({ label, href, icon })

export const hasAccountPanel = (role: Role): role is "student" | "teacher" => role === "student" || role === "teacher"
export const accountPanelPath = (role: "student" | "teacher"): string => (role === "student" ? "/students/menu" : "/teachers/menu")
export function accountPanelLinks(role: "student" | "teacher"): AccountLink[] {
  const links = [
    accountLink(t(".profile"), "/profile", "user-circle"),
    accountLink(t(".account_panel.entries.secret"), "/profile/pin/edit", "key"),
  ]
  if (role === "student") return links
  return [
    ...links,
    {
      ...accountLink(t(".account_panel.entries.add_material"), "/profile/materials/edit", "book-open"),
      cap: "materials",
      fullHref: "/profile/materials",
    },
    {
      ...accountLink(t(".account_panel.entries.add_school"), "/teachers/schools", "building-office-2"),
      cap: "schools",
      fullHref: "/teachers/schools",
    },
  ]
}

type Section = { key: string; icon: IconName }
const section = (key: string, icon: IconName): Section => ({ key, icon })
export const HOME_SECTIONS: Record<Role, readonly Section[]> = {
  student: [
    section("classroom", "academic-cap"),
    section("subjects", "squares-2x2"),
    section("announcements", "megaphone"),
    section("todo", "clipboard-document-check"),
  ],
  teacher: [
    section("today", "clipboard-document-check"),
    section("classrooms", "user-group"),
    section("courses", "book-open"),
    section("announcements", "megaphone"),
    section("history", "clock"),
  ],
  team: [section("regions", "building-library"), section("activity", "bolt")],
  school_admin: [section("overview", "chart-bar"), section("classrooms", "squares-2x2"), section("activity", "bolt")],
}

/** Le filet de couleur en haut de la page ; le fond des barres de progression et des bandeaux. */
export const ROLE_ACCENTS: Partial<Record<Role, string>> = { student: "bg-brand", team: "bg-team", school_admin: "bg-school" }
export type LearnerRole = "student" | "teacher"
export const ROLE_FILL = "bg-brand"
export const ROLE_INK = { text: "text-on-brand", outline: "focus-visible:outline-on-brand" } as const

export type NavStyle = "sidebar" | "sidebar_teacher" | "bottom"
const SIDE = "flex min-h-tap items-center gap-3 rounded-ln px-4 text-sm font-medium transition"
const SIDE_IDLE = "text-mute hover:bg-mist hover:text-ink"
export const NAV_STYLES: Record<NavStyle, { base: string; active: string; idle: string; iconActive: string; iconIdle: string }> = {
  sidebar: { base: SIDE, active: "bg-brand-soft text-ink", idle: SIDE_IDLE, iconActive: "text-brand-strong", iconIdle: "" },
  sidebar_teacher: {
    base: SIDE,
    active: "bg-brand-soft text-brand-strong",
    idle: SIDE_IDLE,
    iconActive: "text-brand-strong",
    iconIdle: "",
  },
  bottom: {
    base: "flex min-h-tap flex-col items-center justify-center gap-1 rounded-ln px-1 py-1.5 text-2xs font-medium transition",
    active: "text-ink",
    idle: "text-mute hover:text-ink",
    iconActive: "rounded-full bg-brand-soft px-4 py-0.5 text-brand-strong",
    iconIdle: "px-4 py-0.5",
  },
}
export const NAV_GRIDS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
}
