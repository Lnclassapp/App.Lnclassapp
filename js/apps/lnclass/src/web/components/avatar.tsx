import { cx } from "#web/lib/cx.ts"

const SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-lg", xl: "size-28 text-3xl" } as const
const TONES = {
  brand: "bg-brand text-on-brand",
  teacher: "bg-teacher text-ink",
  school: "bg-school text-white",
  team: "bg-team text-white",
  gold: "bg-gold text-ink",
} as const
const PLUS = { sm: "size-4 text-2xs", md: "size-5 text-xs", lg: "size-6 text-sm", xl: "size-8 text-base" } as const

export type AvatarTone = keyof typeof TONES
export type AvatarProps = {
  name: string
  src?: string | null | undefined
  size?: keyof typeof SIZES
  tone?: AvatarTone | undefined
  /** La couleur suit cet identifiant plutôt que le nom : deux homonymes se distinguent. */
  toneSeed?: string | null | undefined
  /** Une pastille « + » tant qu'il n'y a pas de photo. */
  addPhoto?: boolean
}

/** `String#sum` de Ruby : la somme des octets, sur 16 bits. */
const byteSum = (text: string): number => new TextEncoder().encode(text).reduce((sum, byte) => sum + byte, 0) % 65536

export function avatarInitials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean)
  const [first, last] = [words[0], words.at(-1)]
  if (first === undefined || last === undefined) return "?"
  return [...new Set([first, last])]
    .map((word) => [...word][0])
    .join("")
    .toUpperCase()
}

/** `ui_avatar`. */
export function Avatar({ name, src, size = "md", tone, toneSeed, addPhoto = false }: AvatarProps) {
  const classes = cx("ui-avatar", SIZES[size])
  if (src) return <img src={src} alt={name} loading="lazy" decoding="async" className={`${classes} object-cover`} />
  const tones = Object.values(TONES)
  const color = tone ? TONES[tone] : tones[byteSum(toneSeed ?? name) % tones.length]
  const avatar = (
    <span role="img" aria-label={name} className={cx(classes, color)}>
      {avatarInitials(name)}
    </span>
  )
  if (!addPhoto) return avatar
  return (
    <span className="relative inline-flex shrink-0">
      {avatar}
      <span
        aria-hidden="true"
        className={cx(
          "absolute -right-0.5 -bottom-0.5 grid place-items-center rounded-full bg-brand font-medium leading-none text-on-brand ring-2 ring-white",
          PLUS[size],
        )}
      >
        +
      </span>
    </span>
  )
}
