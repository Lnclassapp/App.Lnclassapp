import type { Actor } from "../../identity/entities/actor.ts"
import type { Reader } from "../entities/reader.ts"

/** Son adaptateur est la seule définition SQL de la règle de lecture (ADR-0078 §4.3, §6). */
export interface ReadableMessagesPort {
  /** L'élève est lu par sa classe principale active et l'établissement de celle-ci ; l'enseignant et la direction, par actor.schoolId. */
  readerFor(input: { actor: Actor | null }): Promise<Reader>
  /** Publiée, publication venue, fin non atteinte (now), audience qui couvre le lecteur. Un publicId inconnu n'est pas lisible. */
  isReadable(input: { reader: Reader; publicId: string; now: Date }): Promise<boolean>
}
