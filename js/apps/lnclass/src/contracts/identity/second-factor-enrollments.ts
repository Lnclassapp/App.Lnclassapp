import { z } from "zod"
import { sentText, someField } from "#contracts/teams/some-field.ts"

/** Le tracé noir d'un QR code, sur un carré de `size` modules. */
export type QrDrawing = { size: number; path: string }
/** Secret : le serveur ne le garde dans aucun cache, l'écran non plus. */
export type SecondFactorEnrollmentModel = { secret: string; qr: QrDrawing }
/** Rendu une seule fois, par l'activation. date : le jour écrit en tête du fichier, « AAAA-MM-JJ ». */
export type BackupCodesModel = { backupCodes: string[]; date: string }

/** Le formulaire de Rails renvoie aussi le secret affiché : il compte comme un champ envoyé, sans jamais être lu. */
export const SecondFactorEnrollmentBody = someField(z.object({ code: sentText, secret: sentText, secret_uri: sentText }))
