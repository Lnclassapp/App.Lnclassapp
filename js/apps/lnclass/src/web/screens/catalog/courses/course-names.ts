/** « Tle D ». */
export const levelName = (course: { levelName: string; seriesName: string | null }): string =>
  [course.levelName, course.seriesName].filter((name) => name !== null).join(" ")

/** « Leçon 3 », sans « Progression DPFC » : la page l'écrit une fois. */
export const lessonLabel = (subtitle: string | null): string =>
  (subtitle ?? "")
    .split(/[ \t\r\n\f\v]+[·–—-][ \t\r\n\f\v]+/)
    .filter((part) => !/^Progression DPFC/i.test(part))
    .join(" · ")
    .trim()
