/** Une petite valeur gardée par le navigateur ; un stockage refusé (navigation privée) vaut « rien de gardé ». */
export function readStored(area: "local" | "session", key: string): string | null {
  try {
    return (area === "local" ? localStorage : sessionStorage).getItem(key)
  } catch {
    return null // stockage interdit
  }
}

export function store(area: "local" | "session", key: string, value: string | null): void {
  try {
    const storage = area === "local" ? localStorage : sessionStorage
    if (value === null) storage.removeItem(key)
    else storage.setItem(key, value)
  } catch (error) {
    console.warn(`${key} non gardé`, error)
  }
}
