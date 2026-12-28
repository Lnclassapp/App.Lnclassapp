// L'étape sans textes : la clé tient lieu de texte.
export const t = (key: string, _values?: Record<string, string | number>): string => key
export const list = (_key: string): string[] => []
export const PAGES: [path: RegExp, load: () => Promise<void>][] = []
