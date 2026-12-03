export const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export function indexById(rows) {
  const index = Object.create(null);
  for (const row of rows) index[row.id] = row;
  return Object.freeze(index);
}
export function record(keys, values) {
  return Object.freeze(Object.fromEntries(keys.split(' ').map((key,i)=>[key,values[i]])));
}
