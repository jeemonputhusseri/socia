# Socia

Plans, writes, checks and logs posts for one Instagram page. One owner, one page. [`README.md`](README.md) says how to run and
check it. A push to `main` goes live on Netlify.

## Where the work stands: the direction board

**The owner's [direction board](https://claude.ai/artifact/UFJQfAk7wJFdAZxioQd5u8) is the place of truth** for what is left, in
what order, and what the owner has told us about each task. It is a private live page: the owner drags the order, ticks,
discards and writes notes there. [`docs/BOARD.md`](docs/BOARD.md) is its copy in git, for an agent that cannot open it.
[`BACKLOG.md`](BACKLOG.md) keeps the long detail behind some tasks. Where the two differ on order or state, the board wins.

**Read the board before you plan or start work, in every session** (`db_list`, slug `dca5e275-015f-4fd0-9293-10e3dfb4d8ef`,
collection `items`, limit 1000), and keep it true as you work:

- **Order (`o`).** Work down it, smallest first, among the tasks that are Claude's (`w: build`), not started and not held. The
  order is the owner's: never change `o`.
- **What the owner told us (`i`).** `next`: take it next, before anything else. `hold`: do not start it, and say it is held if
  it comes up. `ask`: bring it up and wait for a yes. Empty: free to do, in order.
- **Status (`s`).** `todo`, `doing`, `wait` (what for goes in `on`), `done`, `drop` (discarded, with `why`). Set `doing` when
  you start a task, so no second session takes it. An owner's task is done when they say so.
- **How far it is (`b`).** Set each only when it is true: `built` (the code is in, `s` still `doing`), then `pc` (the tests, the
  type check and the build all pass, `s: wait`). The last step is the owner's tick.
- **Nothing is deleted.** Never send `delete`. A task that will not be done is discarded, and only the owner discards.
- **A task Claude adds** carries `new: true` and an `o` after the last one. It waits under "New from Claude" until the owner
  keeps it. Do not work on it before then, unless the owner asked for it in chat.
- **Never overwrite the owner's `note`, `i` or `o`.** Each write is an `update` with `ifVersion`, and sets `at` (UTC) and
  `by: "claude"`. A row with `by: "you"` was last changed by the owner: read their note.
- **Every report ends with the board tasks it changed**, by title. Titles and details are plain, short words, with no codes.
- **Before a commit, copy the board:** `db_list` with `as_file: true`, then `python scratchpad/board_snapshot.py <that file>`,
  and commit `docs/BOARD.md` and `docs/board_items.json` with the work. Never edit those two by hand.

The other fields: `t` title, `d` detail, `c` category (`simple`, `fix`, `decide`, `build`, `page`), `w` whose turn (`decide`,
`do`, `build`), `g` stage (`now`, `soon`, `later`). The page itself is `scratchpad/status_board/index.html`: publish that file
over the same artifact to change it. The `direction-board` skill holds the rules for its look.
