import { line } from "./lines.ts"
import { rehearse } from "./run.ts"

// Le journal de ce conteneur est recopié dans un journal public : seules les lignes de lines.ts sortent, même quand tout casse.
const print = (text: string): void => void process.stdout.write(`${text}\n`)
process.removeAllListeners("warning")
process.on("warning", () => undefined)
const crash = (): never => {
  print(line("fin", false, {}, "autre"))
  process.exit(1)
}
process.on("uncaughtException", crash)
process.on("unhandledRejection", crash)

const complete = await rehearse({ env: process.env, print })
// Une attente restée en suspens ne doit pas retenir le conteneur ; la dernière ligne est d'abord écrite.
process.stdout.write("", () => process.exit(complete ? 0 : 1))
