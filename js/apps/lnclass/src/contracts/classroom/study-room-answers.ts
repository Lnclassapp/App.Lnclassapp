/** Les champs d'une copie, dans l'ordre du formulaire : `answers[q1]`, `answers[q1][]`, `answers[q1][o1]`, les mêmes qu'en Rails. */
export type StudyRoomEntries = readonly (readonly [name: string, value: string])[]
type Answer = string | string[] | Record<string, string>

/** Les réponses par question ; un trou laissé vide garde sa place dans la liste. Un champ d'un autre nom n'est pas une réponse. */
export function studyRoomAnswersOf(entries: StudyRoomEntries): Record<string, Answer> {
  const answers = new Map<string, string | string[] | Map<string, string>>()
  for (const [name, value] of entries) {
    const [, key, part] = /^answers\[([^\]]+)\](?:\[([^\]]*)\])?$/.exec(name) ?? []
    if (key === undefined) continue
    const before = answers.get(key)
    if (part === undefined) answers.set(key, value)
    else if (part === "") {
      if (Array.isArray(before)) before.push(value)
      else answers.set(key, [value])
    } else if (before instanceof Map) before.set(part, value)
    else answers.set(key, new Map([[part, value]]))
  }
  // fromEntries, et non une affectation : le nom vient du client, « __proto__ » y reste un nom.
  return Object.fromEntries([...answers].map(([key, answer]) => [key, answer instanceof Map ? Object.fromEntries(answer) : answer]))
}
