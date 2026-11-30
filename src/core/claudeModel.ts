/** Effort levels Claude Code accepts for --effort */
export const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const

export type ClaudeEffort = (typeof CLAUDE_EFFORTS)[number]

export const MAX_MODEL_LENGTH = 64

const MODEL_PATTERN = /^[a-z0-9][a-z0-9.\-[\]]{0,63}$/

/**
 * Returns whether a value may be passed to Claude Code as --model: a lower-case alias or id that
 * cannot be read as an option.
 * @param {unknown} value - Value
 * @returns {boolean} - True for a model alias such as opus or a model id
 */
export const isClaudeModel = (value: unknown): value is string =>
  typeof value === 'string' && MODEL_PATTERN.test(value)

/**
 * Returns whether a value is an effort level Claude Code accepts.
 * @param {unknown} value - Value
 * @returns {boolean} - True for one of CLAUDE_EFFORTS
 */
export const isClaudeEffort = (value: unknown): value is ClaudeEffort =>
  (CLAUDE_EFFORTS as readonly unknown[]).includes(value)

/**
 * Returns whether an effort level is below another one, in the order of CLAUDE_EFFORTS.
 * @param {ClaudeEffort} effort - Effort level
 * @param {ClaudeEffort} than - Effort level to compare with
 * @returns {boolean} - False for an equal or higher level
 */
export const isLowerEffort = (effort: ClaudeEffort, than: ClaudeEffort): boolean =>
  CLAUDE_EFFORTS.indexOf(effort) < CLAUDE_EFFORTS.indexOf(than)

/** Aliases that leave the choice to the account, what they run with is unknown */
const OPEN_ALIASES: readonly string[] = ['default', 'best']

/**
 * Returns whether a model alias or id names Opus, such as opus, opus[1m] or claude-opus-4-1. The
 * alias opusplan does not, it runs another model outside plan mode.
 * @param {string} model - Model alias or id
 * @returns {boolean} - True when opus stands as a word of its own
 */
export const namesOpus = (model: string): boolean => /(?:^|[^a-z])opus(?:[^a-z]|$)/.test(model)

/**
 * Returns whether a model alias or id names another model than Opus.
 * @param {string} model - Model alias or id
 * @returns {boolean} - False for Opus and for an alias the account resolves
 */
export const namesOtherThanOpus = (model: string): boolean =>
  !namesOpus(model) && !OPEN_ALIASES.includes(model)
