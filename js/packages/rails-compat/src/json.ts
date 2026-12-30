export type Json = string | number | boolean | null | Json[] | { [key: string]: Json }
export type JsonObject = { [key: string]: Json }

/** undefined : ce n'est pas du JSON. null est une valeur JSON valable. */
export const parseJson = (text: string): Json | undefined => {
  try {
    return JSON.parse(text) as Json
  } catch (error) {
    if (error instanceof SyntaxError) return undefined
    throw error
  }
}

export const isObject = (value: Json | undefined): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** Clé propre seulement : « constructor » ou « __proto__ » ne remontent jamais au prototype. */
export const own = (object: JsonObject, key: string): Json | undefined => (Object.hasOwn(object, key) ? object[key] : undefined)

const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** null si les octets ne sont pas de l'UTF-8 : Buffer.toString remplacerait les octets fautifs sans rien dire. */
export const decodeUtf8 = (bytes: Uint8Array): string | null => {
  try {
    return utf8.decode(bytes)
  } catch (error) {
    if (error instanceof TypeError) return null
    throw error
  }
}
