import { useState } from "react"
import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { LevelClassroomRow, LevelClassroomsReply } from "#contracts/school/level-classrooms.ts"
import type { SchoolLevelsReply } from "#contracts/school/school-levels.ts"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { useRemoteList } from "../school/use-remote-list.ts"

export type ClassPickerState = ReturnType<typeof useClassPicker>

const levelsPath = (schoolPublicId: string) => `/schools/${encodeURIComponent(schoolPublicId)}/levels`

/**
 * La cascade établissement → niveau → classe d'un formulaire : chaque choix charge la liste d'après et vide le reste.
 * `submitDisabled` : l'envoi attend une classe cochée ; sans JavaScript, le bouton n'est jamais désactivé.
 */
export function useClassPicker(
  model: ClassPickerModel,
  { currentClassroomPublicId = null }: { currentClassroomPublicId?: string | null | undefined } = {},
) {
  const [levelSlug, setLevelSlug] = useState(model.levelSlug)
  const [classroomPublicId, setClassroomPublicId] = useState(model.classroomPublicId)
  const levels = useRemoteList<SchoolLevelsReply>(model.levels && { levels: model.levels })
  const classrooms = useRemoteList<LevelClassroomsReply>(model.classrooms && { classrooms: model.classrooms })
  const hydrated = useHydrated()

  const isMine = (row: LevelClassroomRow) => row.publicId === currentClassroomPublicId
  const isClosed = (row: LevelClassroomRow) => row.full || isMine(row)
  const isReady = classrooms.data?.classrooms.some((row) => row.publicId === classroomPublicId && !isClosed(row)) ?? false

  const clearClassrooms = () => {
    setClassroomPublicId(null)
    classrooms.clear()
  }
  return {
    levels,
    levelSlug,
    classrooms,
    classroomPublicId,
    isMine,
    isClosed,
    submitDisabled: hydrated && !isReady,
    pickSchool(publicId: string) {
      setLevelSlug(null)
      clearClassrooms()
      levels.load(levelsPath(publicId))
    },
    clearSchool() {
      setLevelSlug(null)
      clearClassrooms()
      levels.clear()
    },
    /** schoolPublicId : l'établissement coché à cet instant ; une recherche en cours a pu le retirer. */
    pickLevel(slug: string, schoolPublicId: string | null) {
      setLevelSlug(slug)
      if (!schoolPublicId) return clearClassrooms()
      setClassroomPublicId(null)
      classrooms.load(`${levelsPath(schoolPublicId)}/${encodeURIComponent(slug)}/classrooms`)
    },
    pickClassroom: setClassroomPublicId,
  }
}
