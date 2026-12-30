import { useEffect } from "react"
import { useFrame } from "#web/lib/frame.ts"
import { composeTitle } from "#web/lib/page-title.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const mounted = new WeakSet<Element>()

/** `page_title` : « Page · Espace · Lnclass ». Un écran ouvert dans une fenêtre ne renomme pas l'onglet. */
export function Title({ children }: { children: string | null }) {
  const { user } = useShell()
  // Une page d'erreur se redessine dans le navigateur : le titre envoyé par le serveur resterait en double.
  useEffect(() => {
    for (const title of document.querySelectorAll("head > title")) if (!mounted.has(title)) title.remove()
  }, [])
  if (useFrame()) return null
  return (
    <title
      ref={(element) => {
        if (element) mounted.add(element)
      }}
    >
      {composeTitle(children, user?.role ?? null)}
    </title>
  )
}
