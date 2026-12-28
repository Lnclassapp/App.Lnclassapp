export type SchoolLevelRow = { slug: string; name: string }
/** GET /schools/:id/levels */
export type SchoolLevelsReply = { levels: SchoolLevelRow[] }
