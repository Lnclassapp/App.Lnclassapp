# La base de référence

Fictive et toujours identique. `build.sh` la construit (schéma du dépôt, graine, `pg_dump` dans `ref/`) ; `restore.sh` la remet sans Rails. « Maintenant » : mercredi 16 décembre 2026, 10 h 30.

**Se connecter** : PIN `2468` partout. Double facteur : secret `JBSWY3DPEHPK3PXP`, code de secours `abcd-efgh` (Aya Kouassi). Code de récupération de Yann : `24682468`.
Un `public_id` est le nom ci-dessous complété par des `1` jusqu'à 14 caractères ; `O` et `0` y deviennent `o`, `I` devient `i`, `l` devient `L` : `MsgEleves` → `MsgELeves11111`.

| Rôle du comparateur                                 | Compte             | Numéro          | Situation                                                    |
| --------------------------------------------------- | ------------------ | --------------- | ------------------------------------------------------------ |
| `student`                                           | Awa                | 0100000001      | 3ème 1 ; copies, lacunes, médailles, devoirs                 |
| `student_new`                                       | Yann               | 0100000002      | aucune copie                                                 |
| `student_no_class`                                  | Sita               | 0100000003      | sans classe                                                  |
| `student_archived`                                  | Mariame            | 0100000004      | classe de l'an passé, archivée ; retirée de C3e2             |
| `student_tle`                                       | Aminata            | 0100000005      | Tle D 1 ; copies en SVT, une en cours ; salle privée         |
| `teacher`                                           | Koffi              | 0500000001      | 3ème 1, 3ème 2, Tle D 1 ; jours de cours donnés              |
| `teacher_no_days`                                   | Mariam             | 0500000002      | Tle D 1, Tle C 1 ; sans jours                                |
| `teacher_two_schools`                               | Serge              | 0500000003      | deux établissements                                          |
| `teacher_pending`                                   | Brigitte           | 0500000004      | demande en attente                                           |
| `teacher_new`                                       | Armand             | 0500000005      | accueil non terminé                                          |
| `school_head`, `_deputy`, `_educator`, `_secretary` | Lycée des Palmiers | 0700000011 à 14 | les quatre fonctions                                         |
| `school_archived`                                   | ancien censeur     | 0700000016      | accès retiré                                                 |
| `team_admin`, `team_content`, `team_field`          | Aya, Fanta, Moussa | 0700000001 à 03 | équipe                                                       |
| `team_unverified`, `team_challenged`                | Inès ; Aya         | 0700000004 ; 01 | double facteur à créer ; à saisir                            |
| `visitor`, `visitor_known_device`, `guest`          |                    |                 | sans compte ; appareil connu ; enseignant invité d'une salle |

D'autres comptes sans rôle : Jean 0100000006 (Tle C 1), Flore 07 (Flamboyants), Issa 08 (retiré), Kadi 09 (suppression demandée), neuf camarades 0100000020 à 28, Nadia 0100000040 (seule élève de la classe pleine), la directrice des Flamboyants 0700000015, Clarisse 0500000006 (partie), Estelle 07 (refusée).

| Sujet          | Repères                                                                                                                                                                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Écoles         | EcoPalmiers (active), EcoFlamboya (privée), EcoLagune (brouillon), EcoPort (fermée) ; Drena1, Drena2                                                                                                                                                                               |
| Classes        | C3e1, C3e2, C5e1, CTeD1, CTeC1, C2ndA1, C3eA, C6eA, CPortD1, C3ePleine (une place, prise ; code et lien), C3e9Arch (archivée), C4e1Passe et C1eD1Passe (an passé)                                                                                                                  |
| Leçons         | thales, la-cellule (toutes les sortes de question), masse-et-poids-d-un-corps, barycentre-et-lignes-de-niveaux, le-recit, la-colonisation ; limites-de-fonctions (brouillon), la-respiration (archivée)                                                                            |
| Exercices      | ThaX1z à 18z, CeX1z à 5z, PoidsX1z à 8z, BaryX1z à 9z, RecX1z, HistX1z, BrouX1z, ArchX1z                                                                                                                                                                                           |
| Copies         | Copie1z à 25z ; en cours : 7z et 8z (Awa), 23z (Jean), 25z (Aminata, exercice à indices)                                                                                                                                                                                           |
| Devoirs        | DevCours, DevPasse, DevSans, DevArch, DevLot1 à 4, DevTrois2, DevTeD, DevSerge                                                                                                                                                                                                     |
| Salles         | SeanceVenir, SeanceCours, SeanceNotee, SeanceFinie (Tle D 1) ; SalleBac et SeancePrivee ; codes d'invitation en hexadécimal, comme les vrais : voir `parts/rooms.rb`                                                                                                               |
| Annonces, blog | MsgTous, MsgEleves, MsgProfs, MsgDirection, MsgClasses, MsgRetire, MsgArchive, MsgBrouillon, MsgProgramme ; ArtReviser, ArtErreurs, ArtBrouillon, ArtArchive                                                                                                                       |
| Équipe         | campagnes `/poids` (exercice sur la fiche, 26 numéros laissés), `/thales`, `/brouillon`, `/fermee` ; imports ImpLecon1 à 3, ImpEcoles, ImpRefuse (erreur avec valeur attendue), ImpEchec, ImpClasses ; relances RelanceTard, Jour, Venir, Faite ; GenBrief, GenMessage, GenRapport |
| Cartes         | RelaisMarche, RelaisFerme, LotCartes ; neuves `CARTEXNEUVE2` à `4`, activée `CARTEXPRSE22`, annulée `CARTEXANNU22`                                                                                                                                                                 |

Koffi, Awa et les articles ont de vrais fichiers dans `storage/`. Les Flamboyants ont deux pages d'échanges.

Changer la graine : `seed/parts/*.rb`, puis `build.sh`. Un nouvel enregistrement se pose à la fin d'une partie : les ids des autres ne bougent pas.
