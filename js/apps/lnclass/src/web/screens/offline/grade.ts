import { Grading } from "@lnclass/domain/assessment/entities/grading"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"

/** Comme sur le serveur : réponses gardées et questions du cahier, sur le nombre de questions (UDR-0205). */
export const earnsGrade = (
  { questions }: Pick<OfflinePackModel, "questions">,
  { percent, answers }: { percent: number; answers: Readonly<Record<string, unknown>> },
): boolean => {
  const onPaper = questions.filter(({ kind }) => kind === "notebook").length
  return Grading.isMedalEarned(percent, { answered: Object.keys(answers).length + onPaper, questionCount: questions.length })
}

/**
 * La note sur 20 que l'élève lit ; null, « À refaire ». Une copie gardée avant cette règle n'a pas la marque : sa note se dit.
 * La marque vient du téléphone, le pourcentage parfois du serveur : au-dessus du seuil, la note du serveur se dit toujours.
 */
export const gradeOf = (percent: number, earned: boolean | undefined): number | null =>
  earned === false && !Grading.reaches(percent, Grading.PASS_THRESHOLD) ? null : Grading.gradeOn20(percent)
