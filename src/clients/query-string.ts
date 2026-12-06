/** A query string from the parameters that have a value; empty when none has. */
export const qs = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '') as Array<[string, string]>;
  return entries.length ? `?${new URLSearchParams(entries.map(([k, v]): [string, string] => [k, String(v)])).toString()}` : '';
};
