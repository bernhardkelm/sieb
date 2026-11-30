import { createHash } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'

import type { RunWebHosts } from '#core/checkRunSettings.ts'
import { webHostDifference } from '#core/webHosts/webHostList.ts'

/** A stored host list, compared with the built-in list of the time it was stored */
export type StoredHostList = Omit<RunWebHosts, 'source'>

/**
 * Stores a host list once, however many checks ran with it.
 * @param {DatabaseSync} db - Open database
 * @param {readonly string[]} hosts - Hosts WebFetch may reach
 * @returns {string} - Hash that names the list
 */
export const storeHostList = (db: DatabaseSync, hosts: readonly string[]): string => {
  const list = JSON.stringify({
    hosts,
    ...webHostDifference(hosts),
  } satisfies { hosts: readonly string[] } & Omit<StoredHostList, 'hosts'>)
  const hash = createHash('sha256').update(list).digest('hex')

  db.prepare(
    'INSERT INTO check_host_lists (hash, list) VALUES (?, ?) ON CONFLICT (hash) DO NOTHING',
  ).run(hash, list)

  return hash
}

/**
 * Reads a host list.
 * @param {DatabaseSync} db - Open database
 * @param {string} hash - Hash of the list
 * @returns {StoredHostList | null} - List, null when unknown
 */
export const readHostList = (db: DatabaseSync, hash: string): StoredHostList | null => {
  const row = db.prepare('SELECT list FROM check_host_lists WHERE hash = ?').get(hash) as
    | { list: string }
    | undefined

  return row === undefined ? null : (JSON.parse(row.list) as StoredHostList)
}

/**
 * Deletes the host lists no check refers to.
 * @param {DatabaseSync} db - Open database
 * @returns {number} - Deleted lists
 */
export const deleteUnusedHostLists = (db: DatabaseSync): number =>
  Number(
    db
      .prepare(
        `DELETE FROM check_host_lists WHERE NOT EXISTS
           (SELECT 1 FROM checks WHERE checks.host_list_hash = check_host_lists.hash)`,
      )
      .run().changes,
  )
