/** Un fichier d'un envoi, relu du stockage : son nom tel que téléversé et son contenu JSON brut ; malformed : il n'est pas en UTF-8. */
export type ImportFile = { readonly name: string; readonly content: string; readonly malformed?: true }
