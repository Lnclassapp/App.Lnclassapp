import { createElement, useMemo } from "react"
import { qrDrawing } from "#web/lib/qr-drawing.ts"

/** `SignupSource::QR_TAG` : dit que l'élève est venu par le QR, et non par le lien copié. */
const QR_TAG = "qr"
export const qrUrl = (joinUrl: string): string => `${joinUrl}?s=${QR_TAG}`

/** `class_join_qr_svg` : le QR du lien de classe, noir sur blanc dans tous les thèmes ; rien d'autre que le lien n'y est écrit. */
export function ClassJoinQr({ joinUrl }: { joinUrl: string }) {
  const { size, path } = useMemo(() => qrDrawing(qrUrl(joinUrl), "M"), [joinUrl])
  return createElement(
    "svg",
    { viewBox: `0 0 ${size} ${size}`, shapeRendering: "crispEdges", "aria-hidden": true, focusable: false },
    createElement("rect", { width: size, height: size, fill: "#fff" }),
    createElement("path", { d: path, fill: "#000" }),
  )
}
