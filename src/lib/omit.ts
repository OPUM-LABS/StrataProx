/** The same without these: a missing key is not the same as one that is `undefined`. */
export function omit<T extends object, K extends keyof T>(from: T, ...keys: K[]): Omit<T, K> {
  const next = { ...from };
  for (const k of keys) Reflect.deleteProperty(next, k);
  return next;
}
