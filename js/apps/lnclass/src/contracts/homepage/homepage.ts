export type HomepageModel = {
  /** Les matières qui ont un cours publié ; vide, l'écran montre les sept du programme, sans lien. */
  materials: { slug: string; name: string; category: string }[]
  /** Drapeau school_space_enabled : « Espace établissement ». */
  schoolSpace: boolean
}
