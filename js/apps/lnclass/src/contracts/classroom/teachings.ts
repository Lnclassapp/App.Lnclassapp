import type { SelectableClassroom } from "./teaching-selections.ts"

/** Déclarer ou retirer une classe : la bascule et le compteur, à remplacer ensemble. */
export type TeachingReply = { classroom: SelectableClassroom; declaredCount: number }
