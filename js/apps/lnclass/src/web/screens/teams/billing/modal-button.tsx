import type { ReactNode } from "react"
import { ModalLink } from "#web/components/frame.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"

type Props = { href: string; variant?: "primary" | "secondary"; icon: IconName; children: ReactNode }

/** Un bouton qui ouvre une adresse en fenêtre. */
export const ModalButton = ({ href, variant = "primary", icon, children }: Props) => (
  <ModalLink href={href} className={`ui-button ui-button-${variant} ui-button-md`}>
    <Icon name={icon} size="md" />
    {children}
  </ModalLink>
)
