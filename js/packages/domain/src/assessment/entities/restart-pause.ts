const STREAK = 3
/** Secondes : l'écart « d'affilée » entre deux fins, et la durée de la pause après la fin de la 3e. */
const WINDOW = 30 * 60

export const RestartPause = {
  STREAK,
  WINDOW,

  /**
   * completions : les fins des copies terminées de l'élève sur l'exercice, dans n'importe quel ordre ; seules les 3 dernières
   * comptent. → l'heure de reprise si l'élève est en pause à `now`, null sinon.
   */
  resumeAt({ completions, now }: { completions: readonly Date[]; now: Date }): Date | null {
    const last = completions
      .map((at) => at.getTime())
      .sort((a, b) => a - b)
      .slice(-STREAK)
    if (last.length !== STREAK || last.some((at, index) => index > 0 && at - (last[index - 1] ?? 0) >= WINDOW * 1000)) return null

    const resume = new Date(Math.max(...last) + WINDOW * 1000)
    return now < resume ? resume : null
  },
}
