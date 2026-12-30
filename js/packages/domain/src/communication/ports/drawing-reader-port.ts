import type { Result } from "../../shared/result.ts"

/** Les formes sont revérifiées par le domaine (Illustration.isValidShape) : il ne se fie pas à l'adaptateur. */
export type Drawing = { readonly viewBox: string | null; readonly shapes: readonly unknown[] | null }

/** Un SVG envoyé n'est jamais gardé ni rendu tel quel : seules les formes permises par Illustration en sortent. */
export interface DrawingReaderPort {
  /** bytes : MAX_BYTES au plus, déjà vérifiés. Refus : invalid { file: ["unsafe" | "not_svg" | "empty"] }. */
  read(input: { bytes: Uint8Array }): Promise<Result<Drawing>>
}
