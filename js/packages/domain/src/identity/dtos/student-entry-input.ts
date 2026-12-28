import { NumberEntryInput } from "./number-entry-input.ts"

/** Ses messages d'erreur sont ceux de l'élève (student_entries.fr.yml) ; la règle est celle de NumberEntryInput. */
export class StudentEntryInput extends NumberEntryInput {
  static override readonly modelKey: string = "dtos/identity/student_entry_input"
}
