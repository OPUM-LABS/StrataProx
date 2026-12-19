/** A record by server number without one of them; undefined when nothing is left. */
export function without<T>(
  record: Record<string, T> | undefined,
  node: number,
): Record<string, T> | undefined {
  const left = Object.entries(record ?? {}).filter(([key]) => key !== String(node));
  return left.length ? Object.fromEntries(left) : undefined;
}
