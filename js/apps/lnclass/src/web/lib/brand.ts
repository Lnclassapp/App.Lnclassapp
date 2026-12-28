import { useShell } from "./shell-context.tsx"

/** Le logo : le baobab sur bleu, ou celui des enseignants sur leurs pages et dans leur coque Android. */
export function useBrandLogo({ teacher = false } = {}): string {
  const { app } = useShell()
  return teacher || app === "android_teacher" ? "logo/lnclass-teacher.jpeg" : "logo/lnclass.jpeg"
}
