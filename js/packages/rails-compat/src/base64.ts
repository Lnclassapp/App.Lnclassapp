export type Alphabet = "base64" | "base64url"

/** Strict comme Base64.strict_decode64 : Buffer.from ignore les caractères inconnus, ce qui rendrait un jeton altérable. */
export const decodeBase64 = (text: string): Buffer | null => {
  if (text.length % 4 !== 0) return null
  const bytes = Buffer.from(text, "base64")
  return bytes.toString("base64") === text ? bytes : null
}

/** Comme Base64.urlsafe_decode64 : avec ou sans « = » final, les deux alphabets admis. */
export const decodeBase64Url = (text: string): Buffer | null => {
  const standard = text.replaceAll("-", "+").replaceAll("_", "/")
  return decodeBase64(standard.endsWith("=") ? standard : padded(standard))
}

export const padded = (text: string): string => text + "=".repeat((4 - (text.length % 4)) % 4)
