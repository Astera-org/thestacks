export function not<T, S extends T>(
  predicate: (value: T) => value is S
): (value: T) => value is Exclude<T, S>;
export function not<Args extends unknown[]>(
  predicate: (...args: Args) => boolean
): (...args: Args) => boolean;
export function not(predicate: (...args: unknown[]) => boolean) {
  return (...args: unknown[]) => !predicate(...args);
}
