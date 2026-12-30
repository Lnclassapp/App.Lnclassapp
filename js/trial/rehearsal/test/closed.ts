import { rehearse } from "../src/run.ts"

// Le programme, sur une machine qui a Internet : l'adresse du dehors est remplacée par un port fermé.
const ok = await rehearse({
  env: process.env,
  print: (text) => process.stdout.write(`${text}\n`),
  outside: { host: "127.0.0.1", port: 1 },
})
process.exitCode = ok ? 0 : 1
process.stdout.write("", () => process.exit())
