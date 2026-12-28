import { z } from "zod"

export type EditProfileMaterialsModel = {
  /** Toutes les matières du référentiel, par nom. */
  options: { slug: string; name: string }[]
  schoolName: string | null
  values: { material_slugs: string[] }
}
export type ProfileMaterialsModel = { materials: { slug: string; name: string; shortname: string }[] }

/** Une saisie forgée (texte au lieu d'une liste) est une liste vide : 422, jamais 400. */
export const ProfileMaterialsBody = z.object({ material_slugs: z.unknown(), screen: z.unknown() }).partial().catch({})
