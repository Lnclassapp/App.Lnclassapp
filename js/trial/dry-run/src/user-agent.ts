// Des noms courts et fermés : seuls des chiffres de version viennent du texte envoyé par le téléphone.

const firstMatch = (agent: string, table: readonly (readonly [RegExp, string])[]): string =>
  table.find(([pattern]) => pattern.test(agent))?.[1] ?? "inconnu"

const SYSTEMS = [
  [/iPhone|iPad|iPod/, "iOS"],
  [/Windows/, "Windows"],
  [/Macintosh/, "macOS"],
  [/Linux|CrOS/, "Linux"],
] as const

/** Depuis 2023, Chrome écrit « Android 10; K » quelle que soit la vraie version : ce n'est pas un Android 10. */
export const systemOf = (agent: string): string => {
  if (/Android 10; K\)/.test(agent)) return "Android, version cachée par le navigateur"
  const version = /Android (\d{1,2})(?!\d)/.exec(agent)?.[1]
  return version ? `Android ${version}` : firstMatch(agent, [[/Android/, "Android, version inconnue"], ...SYSTEMS])
}

const BROWSERS = [
  [/FBA[NV]|Instagram|WhatsApp|TikTok|musical_ly|; wv\)/, "ouvert dans une autre application"],
  [/SamsungBrowser\//, "Samsung Internet"],
  [/OPR\/|Opera/, "Opera"],
  [/Edg(A|iOS)?\//, "Edge"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/UCBrowser\//, "UC Browser"],
  [/MiuiBrowser\//, "Mi Browser"],
  [/CriOS\/|Chrome\//, "Chrome"],
  [/Safari\//, "Safari"],
] as const
export const browserOf = (agent: string): string => firstMatch(agent, BROWSERS)

/** Le moteur décide de ce que la page peut faire. Par tranches de dix versions, pour garder des groupes assez grands. */
export const engineOf = (agent: string): string => {
  const version = /Chrome\/(\d{2,3})(?!\d)/.exec(agent)?.[1]
  if (version) {
    const from = Math.floor(Number(version) / 10) * 10
    return `Chromium ${from}-${from + 9}`
  }
  return firstMatch(agent, [
    [/iPhone|iPad|iPod/, "WebKit"],
    [/Firefox\//, "Gecko"],
    [/Safari\//, "WebKit"],
  ])
}
