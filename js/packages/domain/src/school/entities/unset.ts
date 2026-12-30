/**
 * Le nil d'un champ non renseigné. Une entité est typée comme sa ligne en base, sans null ; avant l'enregistrement (id) ou
 * la validation (saisie d'un import), un champ absent vaut quand même null, comme en Ruby : errors le signale.
 */
export const UNSET = null as never
