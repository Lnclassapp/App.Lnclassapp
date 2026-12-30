import { join } from "node:path"

/** La racine du dépôt : les schémas d'import, les leçons et la liste des DRENA restent lus dans l'arbre de Rails. */
export const RAILS_ROOT = join(import.meta.dirname, "../../../../../../../..")
