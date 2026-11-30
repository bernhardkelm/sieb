# Auto-check internals

This reference is for a security reviewer or contributor who needs to know exactly what happens
during an Auto-check: which process holds which secret, what reaches Claude, what Claude may do
and where the design stops protecting you. Setup and daily use are in the
[Auto-check guide](../auto-check.md).

On this page

- [Threat model](#threat-model)
- [How a check runs](#how-a-check-runs)
- [Attempts and returns](#attempts-and-returns)
- [Two containers](#two-containers)
- [Secrets](#secrets)
- [Registry and git credentials](#registry-and-git-credentials)
- [Image extraction](#image-extraction)
- [What reaches Claude](#what-reaches-claude)
- [Claude Code permissions](#claude-code-permissions)
- [Claude limits](#claude-limits)
- [Settings of a check](#settings-of-a-check)
- [Escalation](#escalation)
- [Web access](#web-access)
- [Inspect tools](#inspect-tools)
- [Known limits](#known-limits)
- [Worker image](#worker-image)

## Threat model

The image under investigation is untrusted input in two ways. Its files can contain text written
to steer Claude (prompt injection). Its files can also be crafted to exploit the tools that parse
them: crane, GNU tar, syft, git, readelf, objdump, unzip and jq.

The design answers both with the same three ideas. Keep what Claude can do small and read-only.
Keep secrets out of the processes that touch untrusted content where the tooling allows it. Let
nothing a check produces take effect without a person: the only output is a proposal.

The worker never talks to the Kubernetes API and needs no service account.

## How a check runs

The worker image has two commands. The checker (`src/checker/main.ts`, the default) claims checks
and runs Claude. The fetcher (`src/checker/fetcher/fetcherMain.ts`) pulls images and checks out
source. The steps below describe the two-container layout; the differences of the
single-container layout follow.

1. The checker polls `POST /worker/claim` on sieb's worker listener. sieb hands out the first
   check of the [queue](#claude-limits), and only while fewer than `SIEB_CHECK_CONCURRENCY` checks run.
   It counts and starts them in one write transaction, so workers that claim at once never exceed it. The claim carries
   up to three images with their scanned digests, the prompt, the MCP URL, the timeout, the turn limit, a
   [check token](mcp.md#auto-check-tokens), the [settings](#settings-of-a-check) in force and the number of
   the [attempt](#attempts-and-returns).
2. The checker creates its private directory `<workdir>/check-<id>/` and posts the check id and
   the time left to the fetcher's `/prepare` endpoint.
3. The fetcher asks sieb for the registry logins and the image list of the check
   (`POST /worker/checks/<id>/access`), pulls the images into `<shared>/check-<id>/images/`,
   writes the inventories and checks out the source into `<shared>/check-<id>/source/`. See
   [Two containers](#two-containers) for the details.
4. The checker verifies that it can read the workspace, writes the MCP config (mode 600) and the
   permission settings into its private directory, and runs `claude -p` with the workspace as
   working directory and the time left as wall-clock limit.
5. Claude investigates and files its verdict through sieb's MCP endpoint with the check token.
6. The checker reports the result to sieb: status, a short error, Claude's final reply, token
   usage and models, the digests it pulled (primary first), the checked-out source and the settings
   it used. It then
   asks the fetcher to release the check and deletes its own check directory.

Per image the workspace holds `images/<n>-<tag>/` (`untagged` when sieb knows no tag) with:

| Entry | Content | Made by |
| --- | --- | --- |
| `rootfs/` | Flattened filesystem for one platform | `crane export` through the tar filter |
| `image-config.json` | Environment, entrypoint, labels, history | `crane config` |
| `inventory.json` | Packages, trimmed to name, version, type, purl and paths when large | `syft` |

Rules that hold during a run:

- Every pull reads `repository@digest`. When sieb knows no digest, the worker resolves the tag
  once with `crane digest`, so a tag that moves during the check changes nothing. The result
  then carries a note that the scanned digest is unknown.
- The byte cap (`SIEB_CHECKER_IMAGE_MAX_BYTES`) covers all images of a check together. The
  primary image gets the whole cap, each further image what is left. A further image that does
  not fit, or whose pull fails, is removed and named in the prompt as not pulled. A failing
  primary image fails the check.
- The checker sends a heartbeat with the phase (`preparing`, `investigating`, `reporting`) every
  30 seconds and on every change of the phase, until the result is sent. When sieb answers 409, because
  the check was cancelled, timed out or went back to the queue, or 404, the checker kills Claude's process
  group or closes the fetcher request, which stops the fetcher's tools.
- A check without a heartbeat for 2 minutes goes back to the queue, one that runs longer than
  `SIEB_CHECK_TIMEOUT_SECONDS` plus one minute fails. Both at once count as the first. sieb evaluates this
  on every worker and fetcher request, on a cancel, on reads of the queue, of one check and of
  the usage, and every 30 seconds.
- The result is repeated until sieb answers, for 2 minutes, but not past 45 seconds after the stop signal.
  Waits between the tries grow from 2 to 5 seconds, a try takes at most 15 seconds and never longer than
  the time left. A 4xx answer other than 408 and 429 is final, and a refused heartbeat ends the tries. The
  check directory is deleted whether or not the result arrived.
- During a [pause](#claude-limits) the checker polls at least once a minute. A limit it could not
  report to sieb makes it wait itself, from one minute up to five.
- Failed claims back off from the poll interval up to five minutes.
- On SIGTERM the checker kills Claude, [hands the check back](#attempts-and-returns) and exits. Claude's
  own result counts when it was there before the kill. A check that a claim in flight still brought is
  handed back without preparing it.
- Both containers delete leftovers of earlier checks in their own work directory at start. The shared
  volume stays at a start, because Claude may still read it when only the fetcher restarts. The fetcher
  empties both before every preparation.

In the single-container layout (no `SIEB_FETCHER_URL`) the checker does step 3 itself: it pulls
anonymously into `<workdir>/check-<id>/workspace/`, never asks sieb for a login and checks out no
source. A pull the registry refuses fails with "the image needs a registry credential, which only
the fetcher container uses (SIEB_FETCHER_URL)".

The routes are specified in [Worker listener](api.md#worker-listener), the variables in
[Checker container](configuration.md#checker-container) and
[Fetcher container](configuration.md#fetcher-container).

## Attempts and returns

sieb counts the runs of a check in `attempt`, from 1. The claim names the number, and every heartbeat and
the result have to repeat it. For an ended check or an earlier attempt sieb answers 409 and changes
nothing. A worker sieb gave up on, for example after a network outage, therefore kills its run as soon as
it reaches sieb again, also while another worker runs the next attempt. Its check token is deleted at that
point, so Claude files nothing in between either. The fetcher routes take no attempt: a fetcher of an
earlier attempt gets the access of the same check.

A run that stops early for its worker takes its check back to the queue:

| Case | How sieb learns of it |
| --- | --- |
| The checker got SIGTERM or SIGINT | It sends the result `released` |
| The fetcher answered the preparation as stopping or busy, or could not be reached | It sends the result `released`, then waits for the fetcher before the next claim |
| Nothing comes from the checker any more | No heartbeat for 2 minutes |

A cancel wins over all of them, the check is over then. On a return sieb, in one transaction
(`src/server/db/stopRun.ts`, shared with the [limits](#claude-limits)):

1. Puts the check back to `queued` with its id, deletes its token, and clears its start, phase, tier and
   settings. Its place follows from the [order of the queue](#order-of-the-queue).
2. Counts it in `worker_returns`, apart from the returns after a limit, and keeps the token id, so it is not
   handed out again.

Two kinds of checks end instead. A run whose token had filed a proposal ends `done` with it, without
usage and reply. For a lost one the run time lasts until the last heartbeat. A check that returned 3 times
(`MAX_WORKER_RETURNS` in `src/core/checkLimits.ts`) ends `failed`, which bounds what an image gains that
kills its worker. What follows a done check follows here too: an escalated one replaces the proposal it
re-checked, and a handed back one whose settings the worker confirmed can be [escalated](#escalation).

A returned run leaves nothing in the usage overview: its check has not ended, and nothing records what it
used. `sieb_check_worker_returns_total` counts it.

A restart of sieb returns nothing by itself. At its start sieb counts every running check within its total
time as just seen, so the workers have 2 minutes to reach it again. A result sent in between is repeated
as described above.

The worst case of a stop is 53 seconds after the signal: 45 seconds for the result
(`RESULT_AFTER_STOP_MS`), into which a claim in flight falls, and 8 for the clean-up
(`CLEANUP_AFTER_STOP_MS`). It fits the grace period of 60 seconds the
[manifest](../auto-check.md#3-deploy-the-worker) sets.

### Order of the queue

The queue is ordered by the returns of a check beyond those that leave it its place, then by id, for the
claim and for the positions the API answers (`src/server/db/queueOrder.ts`). Two returns after a limit
(`KEPT_PLACE_RETURNS`) and one by a worker (`KEPT_PLACE_WORKER_RETURNS`) keep the place, the ones beyond of
both kinds are added up.

## Two containers

Both containers run in one pod from the same image.

```text
pod sieb-checker
  fetcher  uid 1001, gid 1000   SIEB_FETCHER_SECRET, local secret,
                                registry and git logins of the check it prepares
     ^  POST /ready, /prepare, /release on 127.0.0.1:3102, bearer local secret
  checker  uid 1000, gid 1000   Claude credential, SIEB_WORKER_SECRET, local secret,
                                sieb token of its running check
  volumes  shared        fetcher read-write, checker read-only: images/ and source/
           fetcher-work  HOME, TMPDIR, DOCKER_CONFIG, untrimmed syft output
           checker-work  Claude's HOME and TMPDIR, MCP config, settings
```

What separates them:

- Different uids, same gid. Everything the fetcher writes is readable for the group and closed to
  others (umask 027), so the checker can read the workspace and nothing else of the fetcher.
- The checker mounts the shared volume read-only and does not mount the fetcher's work volume or
  Secret.
- Separate PID namespaces. `shareProcessNamespace` must stay off, otherwise the uid no longer
  keeps the checker out of the fetcher's processes.
- The fetcher's endpoint listens on the pod's loopback address only. The checker accepts
  `SIEB_FETCHER_URL` only as plain http to a loopback address.
- Each container refuses to start with a secret of the other, also as a `_FILE` variant. The
  checker refuses `SIEB_FETCHER_SECRET`. The fetcher refuses `SIEB_WORKER_SECRET`,
  `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN` and `ANTHROPIC_AUTH_TOKEN`.

The fetcher prepares one check at a time. `/ready` answers 409 while a preparation or a release runs or the
fetcher stops, `/prepare` answers 409 while another one or a release runs, and 422 with `stopped: true` when
the fetcher stops. A release goes on after its caller gave up, at most 60 seconds after it asked, and wipes
by check id: until it is over no preparation starts, or it would delete the next one of the same check. The
checker waits for `/ready` before its first claim and after a lost fetcher, so a checker that restarts
claims nothing while the fetcher still ends the preparation of the process before it. A fetcher that
restarts while Claude runs costs nothing.

On SIGTERM the fetcher takes no new connection, aborts its preparation, answers what is pending and closes
each connection with its answer, so a checker that keeps asking for `/ready` does not hold it up. A release
under way may end. After 10 seconds (`FETCHER_STOP_MS` in `src/checker/fetcher/fetcherServer.ts`) it cuts
off what is left and exits.

What the fetcher does in `/prepare`:

1. It asks sieb for the access of the check. sieb answers only for a running check, with the
   images of the claim and at most one registry login, for the registry host of the check's image
   and no other host.
2. It writes the login into a `DOCKER_CONFIG` directory (mode 700, file 600) in its private
   volume, pulls the images sieb listed, and deletes the directory before anything else runs. It
   ignores image names the checker sends. An answer without images fails the preparation.
3. It runs syft, after the docker config is gone.
4. It reads the `org.opencontainers.image.source` and `org.opencontainers.image.revision` labels
   of the primary image and asks sieb for the source (`POST /worker/checks/<id>/source`). sieb
   answers with one to three repository URLs and a login, with the URLs alone for an anonymous
   clone, or with a reason to skip. Without an answer the check goes on without source.
5. For each URL in turn it runs `git init`, a depth-1 `git fetch` over https and
   `git checkout`. It deletes `.git` and the ignore files, contains symlinks like those of an
   image and enforces the size cap. All attempts together get at most five minutes.

Both requests to sieb are repeated after a network error, a timeout (15 seconds), a 408, 429 or 5xx answer,
for at most one minute and never past the time of the check, so a short restart of sieb does not fail
the preparation.

sieb chooses the repository in this order: the image's own source label, an explicit repository
mapping of a credential, the default mapping of the provider. A label counts only for a
repository of the image's own owner (the first path segment). An anonymous clone is granted only
on github.com, gitlab.com or the git host of a stored credential, never on an internal host name.

The fetcher chooses the commit in this order: the revision label when it is a commit id, then
`refs/tags/<tag>` and `refs/tags/v<tag>` for the tag of the primary image, then the default
branch. sieb passes the revision on only for the label's own repository or for an image without
a source label, because an inherited label names the commit of the base image. Tags are tried
only for names of letters, digits and `._+-`, never for `latest` or a digest-only image.

A missing source never fails the check. The prompt names the reason, and the result carries no
source. An anonymous grant whose URLs all fail to clone is reported as a repository that needs a
credential. A fetch above `SIEB_CHECKER_SOURCE_MAX_BYTES` is stopped, a checkout above twice the
cap as well, and a tree above the cap is removed.

## Secrets

| Secret | Held by | How it is protected |
| --- | --- | --- |
| Claude credential | Checker | Read from a mounted file, handed to Claude Code on file descriptor 3 |
| `SIEB_WORKER_SECRET` | sieb, checker | Never passed to a child process |
| Local secret | Checker, fetcher | Authenticates the loopback endpoint, at least 32 characters |
| `SIEB_FETCHER_SECRET` | sieb, fetcher | The only bearer sieb accepts on the two fetcher routes |
| Check token | Checker | In the MCP config outside the workspace, mode 600, deleted with the check |
| Registry login | Fetcher, per check | In a `DOCKER_CONFIG` file, removed right after the pulls |
| Git login | Fetcher, per check | In the environment of the one `git fetch` only |
| Credentials key | sieb | Seals the stored credentials, never leaves sieb |

Child processes get a fresh environment, not the worker's:

- crane, tar and syft get `PATH`, `HOME` and `TMPDIR`, crane in the fetcher also
  `DOCKER_CONFIG`.
- Claude Code gets `PATH`, its own `HOME` and `TMPDIR`, variables that turn off telemetry, error
  reporting, auto-update, nonessential traffic, instruction files, auto memory and prompt
  history, and `CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR=3` or
  `CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR=3`.

Claude Code reads the credential once from that descriptor at start. The credential is therefore
neither in Claude's environment nor on its command line, and Claude Code does not pass the
descriptor or the variable on to the MCP servers it starts. These two variables are not in Claude
Code's public documentation. They were verified with the pinned Claude Code version of the image
(`claude auth status` reports the credential, and a probe MCP server sees neither descriptor nor
credential), and have to be verified again whenever `CLAUDE_CODE_VERSION` changes.

The check token is a token of the requester with the scope to propose. It reaches only the
finding of the check, its CVE and its image, expires 10 minutes after the check timeout and is
deleted when the check ends, see [Auto-check tokens](mcp.md#auto-check-tokens). sieb checks it again in
the transaction that files a proposal, so a request that began before the check ended files nothing
after it.

Mounting secrets as files (the `_FILE` variables) keeps them out of `/proc/<pid>/environ`. It
does not protect them from a process of the same user that reads memory, see
[Known limits](#known-limits).

## Registry and git credentials

sieb stores them sealed with AES-256-GCM, bound to their row, provider, hosts and path prefix,
see [Access credentials](api.md#access-credentials). It hands a login out only on the fetcher
routes, only for a running check, and writes one log line per hand-out without username or
secret.

In the fetcher:

- A registry login exists only in the `DOCKER_CONFIG` file described above.
- A git login is passed as an `http.<repository URL>.extraHeader` through `GIT_CONFIG_*`
  variables of the one `git fetch`. It is never on a command line and never on disk, and git does
  not send it to another URL or after a redirect (`http.followRedirects=false`).
- git runs without system or global config, credential helpers, hooks, submodules, prompts or
  background maintenance, with https as its only protocol. It checks every received object
  (`transfer.fsckObjects`, `fetch.fsckObjects`), writes symlinks as plain files
  (`core.symlinks=false`) and refuses paths that are unsafe on NTFS or HFS+.
- Error texts and log lines of a check have its logins replaced by `[redacted]`. Every fetcher
  log line also has Authorization header values, Bearer and Basic credentials, token fields, URL
  userinfo and token or signature query parameters masked, such as the pull tokens crane gets
  from a registry.

The shared workspace receives only image files, inventories and the source tree without `.git`.
The test suite scans the workspace and every spawned command line for the logins.

With the local secret, a compromised checker can ask its fetcher to prepare any check that runs, also
one of another worker, and read its images and source. It cannot go beyond the running checks, at most 8
at once: sieb answers the fetcher routes only for those, and the fetcher pulls only the images sieb lists.
The worker secret is shared by all workers as well. With it a compromised checker can claim queued checks
with their tokens, as far as `SIEB_CHECK_CONCURRENCY` leaves room, and send heartbeats and results for the
checks of other workers. No login reaches it on any of these ways.

## Image extraction

The stream of `crane export` passes a filter before `tar -x`. The filter:

- enforces the byte cap on the uncompressed stream;
- drops absolute paths and paths with `..`, device files and fifos;
- drops entries below an extracted symlink or below a hard link to one, hard links to
  directories and hard links to anything that was not extracted;
- drops the ignore files ripgrep honors (`.gitignore`, `.ignore`, `.rgignore`,
  `.git/info/exclude`), which would hide image files from Claude's search;
- writes fresh root-owned headers without setuid, setgid or sticky bits.

GNU tar extracts with `--no-same-owner --no-same-permissions`. Afterwards absolute symlinks, and
relative ones that climb above the image root, are rewritten to where they resolve inside the
container. Every symlink that still resolves outside the root is removed. No path below an
image's `rootfs/` therefore leads to another image or to files of the worker.

## What reaches Claude

Claude reads:

- The prompt: sieb's investigation prompt for the finding, plus the worker's description of the
  workspace, the pulled and skipped images and the source or the reason it is missing.
- The workspace: `images/` and, with the fetcher, `source/`.
- sieb's answers through MCP, limited by the check token.
- Web pages from the allowed hosts and search results.
- Tags and metadata of public images through the two registry tools.

With stored credentials the workspace can hold private images and private source code. Everything
Claude reads is sent to Anthropic as part of the model requests.

Claude never receives a registry or git login, the worker secret, the fetcher secret or the local
secret. It has no access to a running container or to the cluster.

Claude writes one thing: a proposal through `propose_decision`. Its final reply is stored with
the check, cut to 4000 characters, and shown in sieb as untrusted plain text.

## Claude Code permissions

The checker runs the unmodified Claude Code binary non-interactively:

| Setting | Effect |
| --- | --- |
| `--tools Read,Grep,Glob,WebFetch,WebSearch` | Only these built-in tools exist. `Bash`, `Edit`, `Write` and subagents are absent |
| `--strict-mcp-config` | Only two MCP servers: sieb and the local inspect server |
| `--permission-mode dontAsk` with an allow list | Every call that is not allowed is denied, never prompted |
| `--max-turns` | The turn limit of the claim |
| `--disable-slash-commands`, `--no-session-persistence` | No commands, no stored transcript |

The allow list holds the sieb tools, the inspect tools, `WebFetch(domain:<host>)` for each
[allowed host](#web-access) and `WebSearch`. The deny list repeats `Bash`, `Edit`, `Write` and
`NotebookEdit`.

File tools are confined to the workspace (`blockReadsOutsideWorkingDirectories`,
`blockWritesOutsideWorkingDirectories`). Read deny rules also cover `/proc`, `/sys`, `/dev`,
`/run`, `/var/run`, `/etc`, `/home`, `/root`, `/tmp`, the MCP config, the settings file and, with
a shared workspace, the checker's whole private check directory. Hooks, bundled skills and auto
memory are off, and the bypass permission mode is disabled.

There is no shell, for three reasons. A shell would give a steered Claude every program in the
worker image, `/proc` with the memory of the processes that hold the Claude credential, and the
MCP config with the check token. Claude Code's Bash rules match command text and are no security
boundary, and its built-in read-only commands such as `cat` or `find` cannot be switched off.
Isolating Bash needs bubblewrap and unprivileged user namespaces, which container runtimes block
under their default seccomp profile. The few binary tools a triage needs run behind the inspect
server instead, which checks every argument.

## Claude limits

The checker decides from the error result of the Claude Code CLI whether a limit ended the run. It
reads the result only when `is_error` is `true` and the `subtype` is `success`, the shape of a turn
that an API error ended. Its text is then written by the CLI or the API. Claude's reply in a result
without that flag is never read, so text Claude quotes from an image or a page, or is talked into
writing, cannot pause the queue.

| Result | Meaning |
| --- | --- |
| `api_error` is `usage_limit_reached` or `api_error_status` is 429, and the text refuses the request itself | No limit, the check fails |
| `api_error` is `usage_limit_reached` | A limit of the plan. The text names it (`session`, `weekly`, `opus`, `sonnet`, `fable`, else `usage`) and the reset time |
| Another `api_error` | No limit |
| `api_error_status` 429 without `api_error` | The rate limit of an API key or a throttle of the API (`rate_limit`) |
| `api_error_status` 529, or the text of repeated 529 errors | `overloaded` |
| Neither field, and the text starts like a plan limit | The plan limit |

A text refuses the request itself when it names long context or 1M context, the context window, length,
size or limit, the input, request or prompt tokens (such as a rate limit of input tokens per minute,
which the text says this request would exceed), an input, prompt, request, message, image or document
that is too long or large, or asks to reduce it. A later try meets the same refusal. A text that starts
like a plan limit or names a rate of requests or output tokens stays a limit, whatever follows. The check fails with Claude's error and nothing pauses.

Without a readable reset time, a text about credits, spend, a budget, switched off access or an admin
is no limit: nothing resets it. 401, 403 and 400 errors never count.

The reset time is read as epoch, ISO time, date, weekday or time of day, in the zone the text names,
else in UTC. A time that has passed, is more than 8 days ahead (6 hours for `session`) or passed less
than 10 minutes ago without a date is dropped. sieb checks the first two again (8 days for every
limit). The patterns live in `src/checker/claude/limitPatterns.ts` and `resetDates.ts`.

The checker logs the raw error of every recognised limit once per run, and of an error that resembles
one, at most 500 characters without control characters: search its log for `raw error`.

On a `limited` result sieb, in one transaction:

1. Puts the check back to `queued` with its id, deletes its token, and clears its start, phase, tier
   and settings. A run whose token had filed a proposal ends `done` with it instead, a second run would
   file another. A check whose returns are used up ends `failed` instead.
2. Records the limit: time, check, limit, reset time, end of the pause, the tier, what the stopped
   run used, and whether it is an echo. The token id stays with the record, so it is not handed out
   again.

Claims answer nothing until the recorded end: the reset time plus two minutes but at least 10 minutes
from the report (`MIN_PAUSE_MS`), else 30, 60 and then 120 minutes for limits without a reset time in a
row. A check that got through since the last of them starts over at 30 (`src/server/db/limitStreak.ts`):

- It started after that limit and ended done.
- It was under way then and ended done more than a minute later (`THROUGH_AFTER_HIT_MS`), since a hard limit
  lets no run go on for that long. The end is its start plus its run time, so a result reported late does
  not count. Neither does a run that a limit stopped and that is done because it had filed its proposal.

Runs that go on finish during the pause.

Runs that go on at once meet the same limit one after the other. A limit is an echo of an earlier one,
itself no echo, when all of this holds (`src/server/db/limitEchoes.ts`). The kind of the limits plays no
part, and every earlier limit is compared, not only the newest:

- The run had started by the time of the earlier limit.
- The pause of the earlier limit would still go on, also when somebody resumed it.
- No check that started after the earlier limit ended done.
- The run names no plausible reset time, or one whose own pause would end at most two minutes
  (`ECHO_SLACK_MS`) after the one of the earlier limit.

An echo pauses nothing and does not step the estimated pauses. The counter in `/metrics`, the hits of the
usage overview and its days leave it out. It is a return of its check, counts as a stopped run with what
the run used, and shows that the limit is shared.

The bounds of the returns after a limit are constants in `src/core/usageLimit.ts`:

| Constant | Value | Rule |
| --- | --- | --- |
| `KEPT_PLACE_RETURNS` | 2 | Returns after a limit that leave a check its place, see [Order of the queue](#order-of-the-queue) |
| `MAX_LIMIT_RETURNS` | 10 | Returns after which the next limit fails the check |
| `MAX_SHARED_LIMIT_RETURNS` | 50 | The same while the limit is shared: it stopped another check since the start of the last one that ended done. Then it is a limit of the plan rather than the doing of one check |
| `MAX_READ_LIMIT_HITS` | 40000 | Newest recorded limits, and newest runs a limit stopped, the usage endpoint reads. The shortest pause allows 4320 pauses in 30 days, each stops at most the 8 runs that may go on at once (34560), more only when somebody keeps resuming. The counter in `/metrics` counts all |

What an image gains that drives Claude into limits is bounded: it delays the queue by the pauses of the
returns of its own checks, and **Resume now** ends each of them.

The worker decides the numbers of a result. Run time, tokens, turns and cost are cut to fixed maximums
(`MAX_CHECK_DURATION_MS` and the `MAX_RUN_` constants in `src/core/checkLimits.ts`) when they arrive and
again when they are summed.

## Settings of a check

The claim carries the model, the effort and the WebFetch hosts sieb's
[settings page](../auto-check.md#settings) sets, read in the transaction that starts the check. Model
and effort are the ones of the [tier](../auto-check.md#model-and-effort-by-risk) of the finding at that
moment, each inherited from Default where the tier leaves it open, or the escalation pair for an
escalated check. The tier itself is stored with the check and never sent to the worker. A later change
does not reach a running check. The [initial choices](../auto-check.md#model-and-effort-by-risk) are stored by the
database migration while nobody has saved model settings. Saved settings keep their values, also ones
somebody cleared. For each value sieb leaves open, and for a claim without settings, the worker uses its
environment, so with the initial choices its model and effort variables have no effect:

| Value | Set in sieb | Left open in sieb |
| --- | --- | --- |
| Model | Passed as `--model` | `SIEB_CHECKER_MODEL`, else the account default |
| Effort | Passed as `--effort` | `SIEB_CHECKER_EFFORT`, else Claude Code's default |
| Web hosts | Exactly the hosts of the claim, an empty list allows none | `SIEB_CHECKER_WEB_DOMAINS`, else the built-in list |

The worker validates the settings again before any value reaches a command line or a permission
rule, with the same rules as sieb. One invalid value makes it refuse the whole claim: the check fails
with "invalid claim: settings" and Claude never starts. Settings are exactly the three keys, each with a
valid value or `null`: a missing, misspelled or further key is invalid too, so a typo never reads as
"left open". Dropping only the bad host would run a check
with another list than the one somebody saved, and unnoticed. sieb in turn leaves a stored own host
out of the claim that its rules refuse, for example after an update that tightened them, so a stored
list only ever gets narrower. While private access is on, it also leaves out every own host nobody
confirmed under it.

With its result the worker reports each value it used and who decided it. sieb stores a report only
when it agrees with the claim: a value sieb sent must come back unchanged and attributed to sieb, and
every other value attributed to the worker, all of them when sieb sent no settings. A report that does
not is logged and dropped. Until a report is stored, and for a worker that sends
none, such as one of an older release that ignores the settings, the check shows what sieb sent as
not confirmed. Host lists are stored once by hash, with their difference to the built-in list of that
time. The [check cleanup](../auto-check.md#how-long-checks-are-kept) deletes a list with the last check that ran with it.

## Escalation

When a check ends done, sieb decides in the same transaction whether to queue it once more, see
[Escalation](../auto-check.md#escalation). The new row names the check it escalates and the one proposal
it re-checks. Both are set by sieb at that moment, no request can set or change them, and a unique index
allows one escalated check per check.

What the model and the effort were comes from the settings the worker confirmed, under these rules:

- Only a model sieb sent counts, and for a check on Opus only an effort sieb sent. The report must repeat
  both, else sieb drops the report and the check is unconfirmed. A worker can therefore confirm them or
  fail to, but no report makes sieb escalate a check its settings would not escalate.
- A check on another model than Opus escalates unless the escalation pair is the very pair it ran with. A
  check on Opus escalates when the escalation model is Opus too and its effort is below the one of the
  pair, in the order `low`, `medium`, `high`, `xhigh`, `max`.
- `opus` as a word of its own in an alias or id is Opus: `opus`, `opus[1m]`, `claude-opus-4-1`. `opusplan`
  is not, it runs another model outside plan mode. `default` and `best` name whatever the account
  resolves them to and never escalate, like no model at all.
- The models in the usage report do not count. They also list the small model Claude Code uses for web
  pages, and a fallback model that answered for a busy one. A check that was sent Opus and fell back counts
  as Opus. One that was sent another model and fell back to Opus escalates, at the cost of one run.

The escalated check runs like any other: same prompt, same token rules, same tools. Its token reaches only
the proposals it filed itself, so Claude cannot read or name the first one, and no argument of
`propose_decision` supersedes a proposal of another check. sieb replaces the first proposal itself when the
escalated check ends done, and only while all of this holds: both proposals are open, each was filed by
the check the row names, they have the same proposer and target, and the decisions on the target are the
ones of the time the first was filed. A check that fails or is cancelled after filing replaces nothing.

Accepting the first proposal supersedes other open proposals for the target, but not one its running
re-check has just filed. That one stays open and shows as outdated, so a stronger verdict is not lost to
a race.

What a compromised worker or a steered Claude gains stays small. It can file an unsure proposal on purpose
and cause at most one more run, with the escalation pair, for each check somebody queued, on a tier that
sieb runs on another model than Opus or on Opus with a lower effort than a pair on Opus. With the initial
choices that is the Rest tier.
In that run it can replace the one unsure proposal with another one for the same finding. The replaced
proposal stays readable, linked from the review of the new one through the first check, and nothing takes
effect without a reviewer.

## Web access

WebFetch reaches only the hosts of the list in force, see [above](#settings-of-a-check). A rule
matches its host only. `*.example.org` matches every subdomain but not `example.org` itself. The
built-in list:

| Purpose | Hosts |
| --- | --- |
| CVE databases and advisories | `nvd.nist.gov`, `services.nvd.nist.gov`, `cve.org`, `www.cve.org`, `cveawg.mitre.org`, `www.cisa.gov`, `osv.dev`, `api.osv.dev`, `advisories.gitlab.com`, `rustsec.org`, `api.first.org` (EPSS) |
| Source hosting | `github.com`, `api.github.com`, `raw.githubusercontent.com`, `gitlab.com` |
| Upstream advisories | `openssl-library.org`, `curl.se`, `nginx.org`, `nodejs.org` |
| Platform releases | `update.k3s.io`, `docs.k3s.io` |
| Go | `pkg.go.dev`, `go.dev`, `proxy.golang.org`, `vuln.go.dev` |
| Distro trackers | `security-tracker.debian.org`, `tracker.debian.org`, `packages.debian.org`, `sources.debian.org`, `salsa.debian.org`, `ubuntu.com`, `launchpad.net`, `packages.ubuntu.com`, `security.alpinelinux.org`, `secdb.alpinelinux.org`, `pkgs.alpinelinux.org`, `gitlab.alpinelinux.org`, `access.redhat.com`, `bugzilla.redhat.com`, `www.suse.com`, `lists.suse.com`, `bugzilla.suse.com`, `bodhi.fedoraproject.org`, `alas.aws.amazon.com`, `linux.oracle.com`, `errata.almalinux.org`, `errata.rockylinux.org`, `packages.wolfi.dev` |
| Package registries | `www.npmjs.com`, `registry.npmjs.org`, `pypi.org`, `crates.io`, `rubygems.org`, `central.sonatype.com`, `repo1.maven.org`, `search.maven.org`, `www.nuget.org`, `api.nuget.org`, `packagist.org` |
| Image registries | `hub.docker.com`, `quay.io`, `ghcr.io` |

Claude Code also lets WebFetch reach a built-in set of preapproved documentation hosts without a
rule. WebSearch stays on. It runs on Anthropic's side and returns results, which Claude can then
only open on the hosts above.

### Hosts sieb accepts

The settings page and its API accept a host only when it passes `src/core/webHosts/webHostProblem.ts`,
which the worker applies to every claim as well:

- A DNS name of lower-case ASCII letters, digits and hyphens, at least two labels, at most 253
  characters, with an alphabetic top level. No scheme, user, port, path, query or trailing dot.
- No IP address in any notation: dotted, short, decimal, octal, hexadecimal or IPv6.
- No name that is internal, reserved or private by convention, or below one: `localhost`, `local`,
  `localdomain`, `internal`, `intranet`, `lan`, `home`, `corp`, `mail`, `private`, `arpa` (with
  `home.arpa`), `test`, `example`, `invalid`, `onion`, `alt`, `svc` (with `cluster.local`), `ts.net`
  and others, and no known DNS service that answers with the address in the name or a loopback address,
  such as `nip.io` or `1u.ms`. The list is in `src/core/webHosts/refusedHostSuffixes.ts`.
- No internationalised name and no `xn--` label: look-alike names cannot be told apart by eye in a
  list people review.
- At most one leading `*.`, with at least two labels behind it, and not over a registry suffix such
  as `co.uk` or a known domain where anyone gets a name, such as `github.io` or `amazonaws.com`. The list
  is in `src/core/webHosts/sharedHostSuffixes.ts`.
- At most 50 own hosts. A built-in host cannot be added, and a wildcard must not cover a built-in
  host that is switched off.

The rules look at the name only, and the lists of names are best effort: they catch mistakes and known
services, not every one of them. Any public name can resolve to a private address, and anyone can
register another one. The NetworkPolicy is the boundary that stops it. `SIEB_CHECKER_WEB_DOMAINS` belongs to the operator and is checked for the
syntax of a host and a limit of 200 entries only.

### What the list does not stop

The list narrows exfiltration, it does not close it. A steered Claude can put what it read into
the path or query of a request to an allowed host, for example a GitHub URL, and whoever operates
that host or controls content there may see it. It can also put text into search queries. What it
can read is the workspace, the prompt and sieb's answers for the finding of the check. With
stored credentials the workspace includes private images and private source code. Shorten the
list to tighten this, for example to the hosts of your own distro and ecosystems. Any signed-in user
can change it in sieb. Each change is logged with its author. While private access is on sieb
refuses every save after which a check may reach more hosts without an explicit confirmation, which is
logged as well: a new own host, a built-in host switched on again, and a switch between sieb and the
worker, whose list sieb does not know. Own hosts saved unconfirmed while private access was off stay out
of the claims once it is on. MCP and check tokens cannot reach
the settings, they are no credential for `/api`.

The list is a rule inside Claude Code, not a network boundary. The
[NetworkPolicy](../auto-check.md#set-it-up) is the boundary, and it is required.

## Inspect tools

The inspect server is a stdio MCP server shipped in the worker image. Claude Code starts it for
each check with the workspace as its only argument and `PATH` as its only configured variable. It
inherits Claude's environment on top, without the Claude credential. Its tools are read-only and
named `mcp__inspect__<tool>`:

| Tool | Arguments | Runs |
| --- | --- | --- |
| `strings` | `path`, `minLength` (3 to 64, default 6), `pattern`, `regex`, `ignoreCase` | `strings -a -n <minLength>` |
| `readelf` | `path`, `mode`, and the same filter | `readelf` with the fixed flags of the mode, wide output |
| `objdump` | `path`, `mode`, `symbol`, and the same filter | `objdump -p`, `-h -w` or `-d --no-show-raw-insn --disassemble=<symbol>` |
| `unzip_list` | `path` | `unzip -l`, lists without extracting |
| `jq` | `path` of a `.json` file up to 64 MiB, `filter` up to 500 characters | `jq -M -- <filter> <path>` |
| `registry_tags` | `repository` without tag or digest, `prefix`, `limit` (1 to 500, default 100) | `crane ls --omit-digest-tags` |
| `registry_image` | `ref` with tag or digest, `platform` (default `linux/amd64`) | `crane digest`, `crane manifest`, `crane config` |

The `readelf` modes are `header`, `sections`, `segments`, `dynamic`, `symbols`,
`dynamic_symbols`, `notes` and `versions`. The `objdump` modes are `private_headers`,
`section_headers` and `disassemble_symbol`.

Rules for the file tools:

- A path is resolved with all symlinks followed and must be a regular file inside the workspace.
  Absolute paths outside it, `..` and symlinks that lead outside are refused.
- Commands run without a shell, with `PATH` as their whole environment, the workspace as working
  directory, a 30 second timeout and 64 KiB of output. Output over the cap is cut with a note.
  Only the tail of stderr is kept, so a failing command still reports its exit code.
- A `pattern` (plain text, or an extended regular expression with `regex`) filters lines before
  the cap. The filter reads at most 32 MiB of tool output and says so when later matches are
  missing.
- A symbol for `disassemble_symbol` holds letters, digits and `_ . $ @` only.
- A jq filter must not use `import`, `include`, `env`, `$ENV`, `input_filename` or the module
  search builtins.
- objdump disassembles only code of the worker's own architecture. readelf, strings and the
  other tools read any architecture.

Rules for the two registry tools, which let Claude see whether a base or upstream image tag was
rebuilt after a fix:

- They read anonymously. crane gets `PATH` and a `DOCKER_CONFIG` that does not exist as its whole
  environment, so it never finds a login.
- The registry must be on the default list of public registries: `docker.io` and its aliases,
  `mirror.gcr.io`, `ghcr.io`, `quay.io`, `registry.k8s.io`, `gcr.io`, `public.ecr.aws`,
  `mcr.microsoft.com` and `cgr.dev`. A reference without a registry means Docker Hub. The list
  keeps the tools from becoming a channel to an arbitrary host.
- A reference is lower case, at most 300 characters, without option syntax, port or IP address.
- Each crane call gets the 30 second timeout. The tag listing reads at most 4 MiB, the manifest
  256 KiB and the config 1 MiB. `registry_image` answers JSON with the digest, the platforms,
  the creation time, the labels and up to 60 history steps.

Go build information needs no tool of its own: syft records the Go modules of binaries in
`inventory.json`.

## Known limits

Exfiltration through allowed channels. WebFetch to an allowed host and WebSearch can carry what
Claude read, see [Web access](#web-access). With stored credentials that includes private images
and source code.

Same user within a container. In the checker, the worker process, Claude Code, the inspect server
and every inspect tool run as one user. Code execution in any of them, for example through a
memory corruption bug in readelf, objdump, unzip or jq triggered by a crafted image file, can
read the memory of the others and so the worker secret, the local secret, the Claude credential
and the check token. In the single-container layout crane, tar and syft run there too.

Parsers next to the logins. In the fetcher, crane, GNU tar, syft and git parse untrusted content
under the user that holds the logins of the check. syft runs after the docker config is gone, but
an exploit in one of these tools could still read a login from the fetcher's memory or from the
environment of a running `git fetch`.

The source may not match the image. Without a revision label or a matching git tag the checkout
is the default branch. The prompt and the Checks page say which one was used.

One platform. A multi-platform image is exported for `SIEB_CHECKER_PLATFORM` only.

What contains the rest is the pod specification: no service account token, a read-only root
filesystem, size limits on the volumes, no capabilities, the default seccomp profile and the
NetworkPolicy that closes private addresses and the cloud metadata endpoint. Keep the worker
image current so the parsers get their fixes. And a proposal changes nothing until a person
accepts it in sieb.

## Worker image

`ghcr.io/bernhardkelm/sieb-checker` is built from `Dockerfile.checker` with the same tags and
platforms (`linux/amd64`, `linux/arm64`) as the main image. It contains:

- Node from the `node:<version>-alpine` base image, pinned by its index digest (`NODE_IMAGE`).
- The worker source with all of `src/core`, plus the MCP server SDK and zod for the inspect
  server.
- Claude Code, the native binary of `@anthropic-ai/claude-code-linux-<arch>-musl`, taken from
  its npm tarball after checking the registry's sha512 `dist.integrity`
  (`CLAUDE_CODE_VERSION`, `CLAUDE_CODE_INTEGRITY_AMD64`, `CLAUDE_CODE_INTEGRITY_ARM64`). No
  install script runs.
- crane and syft as release binaries, checked against pinned sha256 sums (`CRANE_VERSION`,
  `SYFT_VERSION`).
- From Alpine, pinned to their upstream version in a way that admits Alpine's security rebuilds:
  `binutils`, `jq` and `unzip` behind the inspect tools, GNU `tar`, `git` for the fetcher,
  `bash`, which Claude Code requires on Alpine, `file`, and `tini` as init.

The entrypoint is `tini -- node` with `src/checker/main.ts` as the default command. tini forwards
SIGTERM and reaps the processes of killed process groups. The image runs as the non-root user
`node` (uid 1000), the fetcher under the uid the pod gives it, and writes only below `/work` and
`/shared`.

CI runs the image once before publishing it. It must refuse to start without `SIEB_WORKER_URL`
as checker and as fetcher, print the git and Claude Code versions and answer `tools/list` on the
inspect server. Updating Claude Code is described in the
[contributor guide](../../CONTRIBUTING.md).
