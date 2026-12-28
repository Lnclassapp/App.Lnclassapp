/** L'heure vient toujours d'ici (le « clock: » des use cases Ruby) : un test la fixe. */
export interface Clock {
  now(): Date
}

export const systemClock: Clock = { now: () => new Date() }
export const fixedClock = (at: Date | string): Clock => ({ now: () => new Date(at) })
