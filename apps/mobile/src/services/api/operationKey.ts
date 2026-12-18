/** Reuse the durable queue identifier across requests, including timeout recovery. */
export function operationKey(key?: string) {
  return key ? { headers: { 'Idempotency-Key': key } } : undefined;
}
