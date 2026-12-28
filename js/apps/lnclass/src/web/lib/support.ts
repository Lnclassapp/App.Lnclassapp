import help from "#i18n/generated/shared/help_sheet.ts"
import { scope } from "#i18n/index.ts"
import type { IconName } from "#web/components/icon-names.gen.ts"
import { HELP_PATH } from "./paths.ts"
import { whatsappUrl } from "./share.ts"
import { firstName, type ShellAbout, type ShellUser, type SupportConfig } from "./shell.ts"

const t = scope(help, "shared.help_sheet")

export type SupportContact = { key: "faq" | "whatsapp" | "call"; icon: IconName; href: string; hint: string | null; external: boolean }

/** Les contacts de la feuille d'aide : la FAQ, puis WhatsApp et le téléphone s'ils sont réglés. `user` écrit le message prêt (UDR-0128). */
export function supportContacts(support: SupportConfig, user: ShellUser | null = null): SupportContact[] {
  const contacts: SupportContact[] = [{ key: "faq", icon: "question-mark-circle", href: HELP_PATH, hint: t(".faq.hint"), external: false }]
  if (support.whatsapp) {
    const { hours, whatsappReply: reply } = support
    const hint = hours && reply ? t(".whatsapp.hint", { hours, reply }) : hours || reply || t(".whatsapp.hint_default")
    contacts.push({
      key: "whatsapp",
      icon: "chat-bubble-left-right",
      href: whatsappUrl(whatsappMessage(user), support.whatsapp),
      hint,
      external: true,
    })
  }
  if (support.phone) {
    const hint = support.hours ? t(".call.hint", { hours: support.hours }) : null
    contacts.push({ key: "call", icon: "phone", href: `tel:+${support.phone}`, hint, external: false })
  }
  return contacts
}

/** « Bonjour, je suis Awa, élève de 3ème B, … » ; le message simple pour l'équipe ou sans détails. */
export function whatsappMessage(user: ShellUser | null): string {
  if (!user?.about || user.role === "team") return t(".whatsapp.message.plain")
  const name = user.role === "student" ? firstName(user) : user.name
  const who = [name, roleOf(user, user.about), user.about.school].filter((part) => part !== null).join(", ")
  return t(".whatsapp.message.introduced", { who })
}

function roleOf({ role }: ShellUser, { classroom, gender, material }: ShellAbout): string {
  if (role === "student") return classroom ? t(".whatsapp.message.student", { classroom }) : t(".whatsapp.message.student_alone")
  if (role !== "teacher") return t(".whatsapp.message.school_admin")
  return material ? t.dynamic(`.whatsapp.message.teacher.${gender}`, { material }) : t.dynamic(`.whatsapp.message.teacher_alone.${gender}`)
}
