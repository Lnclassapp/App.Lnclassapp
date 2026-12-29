import { type ChangeEvent, useEffect, useState } from "react"

/**
 * `communication--theme-preview` : le thème coché recolore les illustrations du formulaire. Sans JavaScript, elles restent en « Ciel » :
 * le rendu du serveur ne pose rien.
 */
export function useThemePreview(initial: string) {
  const [theme, setTheme] = useState<string>()
  useEffect(() => setTheme(initial), [initial])
  return { theme, onChange: (event: ChangeEvent<HTMLInputElement>) => setTheme(event.currentTarget.value) }
}
