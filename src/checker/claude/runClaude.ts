import type { WorkerClaim, WorkerResultParts } from '#core/workerProtocol.ts'
import type { ReportedRunSettings } from '#core/checkRunSettings.ts'
import type { CheckerConfig } from '#checker/checkerConfig.ts'
import { CheckFailure } from '#checker/CheckFailure.ts'
import { claudeArgs, claudeEnv } from '#checker/claude/claudeInvocation.ts'
import { claudeResult, parseClaudeOutput } from '#checker/claude/claudeOutput.ts'
import { limitLogLine } from '#checker/claude/usageLimit.ts'
import { workspacePrompt } from '#checker/claude/workspacePrompt.ts'
import type { PreparedCheck } from '#checker/prepare/prepareTypes.ts'
import type { ProcessRunner } from '#checker/process/processRunner.ts'
import { runCaptured } from '#checker/process/runCaptured.ts'
import type { CheckLayout } from '#checker/workspace/checkLayout.ts'

const STDOUT_MAX_BYTES = 8 * 1024 * 1024

/** What one Claude run needs */
export interface ClaudeRunContext {
  runner: ProcessRunner
  config: CheckerConfig
  settings: ReportedRunSettings
  signal: AbortSignal
  log: (line: string) => void
  timeoutMs: number
}

/**
 * Runs headless Claude Code in the check workspace and maps its output to result parts. The
 * credential reaches Claude on file descriptor 3. A run that ended by itself before the abort
 * reached it keeps its result.
 * @param {WorkerClaim} claim - Claimed check
 * @param {PreparedCheck} prepared - Prepared and skipped images and the source, named in the prompt
 * @param {CheckLayout} layout - Prepared check paths
 * @param {ClaudeRunContext} context - Runner, config, run settings, abort signal, log and time left
 * @returns {Promise<WorkerResultParts>} - Status, error, usage and reply, or the limit that stopped the run
 * @throws {CheckFailure} - When the run was aborted before Claude had a result
 */
export const runClaude = async (
  claim: WorkerClaim,
  prepared: PreparedCheck,
  layout: CheckLayout,
  context: ClaudeRunContext,
): Promise<WorkerResultParts> => {
  const { config } = context
  const prompt = workspacePrompt(claim, config.platform, prepared)
  const run = await runCaptured(
    context.runner,
    {
      command: 'claude',
      args: claudeArgs(prompt, layout, claim.maxTurns, context.settings),
      cwd: layout.workspace,
      env: claudeEnv(config.credential.kind, config.path, layout),
      stdin: 'ignore',
      fd3Input: config.credential.value,
    },
    { signal: context.signal, timeoutMs: context.timeoutMs, maxStdoutBytes: STDOUT_MAX_BYTES },
  )

  const output = parseClaudeOutput(run.stdout)

  // a killed process has no exit code
  if (run.aborted && (run.exit.code === null || output === null)) {
    throw new CheckFailure('Claude aborted')
  }

  const result = claudeResult(run, output, claim.timeoutSeconds, new Date())
  const line =
    result.status === 'done'
      ? null
      : limitLogLine(claim.checkId, output, run.stderr, result.limit ?? null)

  if (line !== null) {
    context.log(line)
  }

  return result
}
