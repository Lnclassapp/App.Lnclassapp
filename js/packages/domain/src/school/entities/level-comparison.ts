export type ComparedLevel = { readonly slug: string; readonly submitted: number; readonly expected: number }

export const LevelComparison = {
  /**
   * Le slug du niveau dont la part de devoirs rendus est la plus basse (rapport exact, le premier en cas d'égalité) ;
   * null sous deux niveaux comparables (un niveau sans devoir attendu ne se compare pas).
   */
  weakestSlug(rows: readonly ComparedLevel[]): string | null {
    const comparable = rows.filter((row) => row.expected > 0)
    if (comparable.length < 2) return null
    // Produits en croix : le rapport exact, sans arrondi.
    return comparable.reduce((min, row) => (row.submitted * min.expected < min.submitted * row.expected ? row : min)).slug
  },
}
