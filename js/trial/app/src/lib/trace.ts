import type { TraceEvent } from "@lnclass/trial-contract"

export const TRACE_PREFIX = "[lnclass-trial]"

/** Une ligne par événement, lue par les essais automatiques. */
export function trace(event: TraceEvent): void {
  console.debug(`${TRACE_PREFIX} ${JSON.stringify(event)}`)
}
