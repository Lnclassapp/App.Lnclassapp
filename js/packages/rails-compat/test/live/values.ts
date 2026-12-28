// Les autres valeurs écrites par Node, relues par le vrai Rails. Demande Ruby : voir ../rails/README.md.
import { spawnSync } from "node:child_process"
import { isDeepStrictEqual } from "node:util"
import { activeRecordEncryption, cookieJar, keyGenerator, messageVerifier, offlinePackSigner } from "../../src/index.ts"
import { vectors } from "../vectors.ts"
import { REPO, rubyCommand } from "./rails-server.ts"

const keys = keyGenerator(vectors.secret_key_base)
const jar = cookieJar(keys)
const { primary_key, deterministic_key, key_derivation_salt } = vectors.encryption
const secrets = { primaryKey: primary_key, deterministicKey: deterministic_key, keyDerivationSalt: key_derivation_salt }
const { randomized, deterministic } = activeRecordEncryption(secrets)
const signer = offlinePackSigner(keys)
const now = new Date()
const later = new Date(now.getTime() + 86_400_000)
const longAgo = new Date(now.getTime() - 31 * 86_400_000)
const claims = { studentId: 9, exerciseId: 8, digest: "abc", issuedAt: now }
const object = { v: "é<&>", s: null, n: 1.5 }
const long = "é<&>\u2028".repeat(200)

const written = {
  cookies: {
    signed: jar.writeSigned("signed", "jeton-é/+=", later),
    object: jar.writeSigned("object", object),
    encrypted: jar.writeEncrypted("encrypted", "CODE<&>é", later),
    moved: jar.writeSigned("autre", "x", later),
    expired: jar.writeSigned("expired", "x", longAgo),
  },
  verifier: messageVerifier(keys.generateKey("revision_attempt")).generate(object, { purpose: "revision_attempt", expiresAt: later }),
  global_id: messageVerifier(keys.generateKey("signed_global_ids"), { encoding: "base64url-padded" }).generate("gid://app/X/77", {
    purpose: "attachable",
  }),
  pack: signer.sign(claims),
  old_pack: signer.sign(claims, longAgo),
  card: deterministic.encrypt("ABCD2345WXYZ"),
  totp: randomized.encrypt("JBSWY3DPEHPK3PXP"),
  long: randomized.encrypt(long),
}
const expected = {
  signed: "jeton-é/+=",
  object,
  encrypted: "CODE<&>é",
  moved: null,
  expired: null,
  verifier: object,
  global_id: "gid://app/X/77",
  pack: { student_id: 9, exercise_id: 8, digest: "abc" },
  old_pack: null,
  old_pack_expired: true,
  card: "ABCD2345WXYZ",
  card_stored: written.card,
  totp: "JBSWY3DPEHPK3PXP",
  long,
}

const [command, ...args] = rubyCommand("read.rb")
const { stdout, status } = spawnSync(command, args, {
  cwd: REPO,
  input: JSON.stringify(written),
  encoding: "utf8",
  stdio: ["pipe", "pipe", "inherit"],
})
if (status !== 0) throw new Error("Rails n'a pas répondu")
const read = JSON.parse(stdout) as Record<string, unknown>
const wrong = Object.entries(expected).filter(([name, value]) => !isDeepStrictEqual(read[name], value))
for (const [name] of Object.entries(expected)) console.log(`${wrong.some(([bad]) => bad === name) ? "NON" : "OUI"}  Rails relit ${name}`)
process.exitCode = wrong.length === 0 ? 0 : 1
