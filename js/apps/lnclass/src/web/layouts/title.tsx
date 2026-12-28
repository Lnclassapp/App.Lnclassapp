import { useFrame } from "#web/lib/frame.ts"
import { composeTitle } from "#web/lib/page-title.ts"
import { useShell } from "#web/lib/shell-context.tsx"

/** `page_title` : « Page · Espace · Lnclass ». Un écran ouvert dans une fenêtre ne renomme pas l'onglet. */
export function Title({ children }: { children: string | null }) {
  const { user } = useShell()
  return useFrame() ? null : <title>{composeTitle(children, user?.role ?? null)}</title>
}
