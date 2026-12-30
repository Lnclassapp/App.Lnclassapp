// Chargé avant l'app Node (NODE_OPTIONS=--import) : « maintenant » est l'instant de la graine, comme dans le Rails de référence.
// L'app ne sait rien de ce fichier, et rien d'autre que le comparateur ne le charge.
const instant = Date.parse(process.env.LNCLASS_FROZEN_NOW ?? "")
if (Number.isNaN(instant)) throw new Error("LNCLASS_FROZEN_NOW manque")

const Real = globalThis.Date
const Frozen: DateConstructor = new Proxy(Real, {
  construct: (target, args, caller) =>
    Reflect.construct(target, args.length === 0 ? [instant] : args, caller === Frozen ? target : caller) as object,
  apply: () => new Real(instant).toString(),
  get: (target, key, receiver) => (key === "now" ? () => instant : (Reflect.get(target, key, receiver) as unknown)),
})
Real.prototype.constructor = Frozen
globalThis.Date = Frozen
