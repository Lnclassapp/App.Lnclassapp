import chevronDown from "@icons/20/solid/chevron-down.svg?raw"
import chevronLeftMini from "@icons/20/solid/chevron-left.svg?raw"
import chevronRightMini from "@icons/20/solid/chevron-right.svg?raw"
import invalid from "@icons/20/solid/exclamation-circle.svg?raw"
import retry from "@icons/24/outline/arrow-path.svg?raw"
import signOut from "@icons/24/outline/arrow-right-start-on-rectangle.svg?raw"
import share from "@icons/24/outline/arrow-up-on-square.svg?raw"
import book from "@icons/24/outline/book-open.svg?raw"
import school from "@icons/24/outline/building-office-2.svg?raw"
import whatsapp from "@icons/24/outline/chat-bubble-left-right.svg?raw"
import check from "@icons/24/outline/check.svg?raw"
import success from "@icons/24/outline/check-circle.svg?raw"
import chevronLeft from "@icons/24/outline/chevron-left.svg?raw"
import chevronRight from "@icons/24/outline/chevron-right.svg?raw"
import clipboard from "@icons/24/outline/clipboard-document.svg?raw"
import more from "@icons/24/outline/ellipsis-vertical.svg?raw"
import warning from "@icons/24/outline/exclamation-triangle.svg?raw"
import eye from "@icons/24/outline/eye.svg?raw"
import eyeSlash from "@icons/24/outline/eye-slash.svg?raw"
import home from "@icons/24/outline/home.svg?raw"
import inbox from "@icons/24/outline/inbox.svg?raw"
import info from "@icons/24/outline/information-circle.svg?raw"
import key from "@icons/24/outline/key.svg?raw"
import moon from "@icons/24/outline/moon.svg?raw"
import phone from "@icons/24/outline/phone.svg?raw"
import plus from "@icons/24/outline/plus-circle.svg?raw"
import help from "@icons/24/outline/question-mark-circle.svg?raw"
import profile from "@icons/24/outline/user-circle.svg?raw"
import error from "@icons/24/outline/x-circle.svg?raw"
import close from "@icons/24/outline/x-mark.svg?raw"
import bookSolid from "@icons/24/solid/book-open.svg?raw"
import homeSolid from "@icons/24/solid/home.svg?raw"
import { cx } from "../lib.tsx"

const ICONS = {
  book,
  bookSolid,
  check,
  chevronDown,
  chevronLeft,
  chevronLeftMini,
  chevronRight,
  chevronRightMini,
  clipboard,
  close,
  error,
  eye,
  eyeSlash,
  help,
  home,
  homeSolid,
  inbox,
  info,
  invalid,
  key,
  moon,
  more,
  phone,
  plus,
  profile,
  retry,
  school,
  share,
  signOut,
  success,
  warning,
  whatsapp,
}
export type IconName = keyof typeof ICONS

const SIZES = { sm: "size-4", md: "size-5", lg: "size-6", xl: "size-8" }
export type IconSize = keyof typeof SIZES
export const iconSize = (size: IconSize): string => SIZES[size]

export function Icon({ name, size = "md", className }: { name: IconName; size?: IconSize | undefined; className?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      className={cx("inline-grid shrink-0 [&>svg]:size-full", SIZES[size], className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: dessins du dépôt (vendor/heroicons), jamais une saisie
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  )
}
