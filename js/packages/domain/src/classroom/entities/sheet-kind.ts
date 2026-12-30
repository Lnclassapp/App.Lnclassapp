const DEVOIRS_FROM = 3
export type SheetKindName = "interros" | "devoirs"

/** Interros (1 ou 2 exercices) ou devoirs (3 ou plus) : le seuil partagé par « Ma classe » et les notifications (ADR-0146). */
export const SheetKind = {
  DEVOIRS_FROM,
  for: (exerciseCount: number): SheetKindName => (exerciseCount >= DEVOIRS_FROM ? "devoirs" : "interros"),
}
