export interface StudyRoomPurgeCounts {
  readonly copies: number
  readonly subjects: number
  readonly answerKeys: number
  readonly grades: number
}

export interface StudyRoomPurgeRepositoryPort {
  /** Rend le nombre de lignes supprimées. Les séances elles-mêmes restent. */
  purgeBefore(input: { cutoff: Date }): Promise<StudyRoomPurgeCounts>
}
