import QRCode from "qrcode"
import type { QrDrawing } from "#contracts/identity/second-factor-enrollments.ts"

/** Correction d'erreurs H, comme RQRCode par défaut. Un tracé, pas du HTML : l'écran n'a rien à assainir. */
export function qrDrawing(text: string, errorCorrectionLevel: "H" | "M" = "H"): QrDrawing {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel }).modules
  let path = ""
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const start = x
      while (x < size && data[y * size + x]) x++
      if (x > start) path += `M${start} ${y}h${x - start}v1h-${x - start}z`
    }
  }
  return { size, path }
}
