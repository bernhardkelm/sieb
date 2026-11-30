/**
 * Groups items by a key, keeping the input order inside each group and the order of first
 * appearance between groups.
 * @param {readonly T[]} items - Items
 * @param {(item: T) => K} key - Group key of an item
 * @returns {Map<K, T[]>} - Groups by key
 */
export const groupBy = <T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> => {
  const groups = new Map<K, T[]>()

  for (const item of items) {
    const group = groups.get(key(item))

    if (group) {
      group.push(item)
    } else {
      groups.set(key(item), [item])
    }
  }

  return groups
}
