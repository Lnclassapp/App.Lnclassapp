/** account_photo_src : l'adresse de la photo d'un compte ; null sans photo. La version change avec le fichier, donc l'adresse aussi. */
export const accountPhotoUrl = (publicId: string, version: string | null): string | null =>
  version === null ? null : `/accounts/${publicId}/photo?v=${encodeURIComponent(version)}`
