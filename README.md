# Socia

Plans, writes, checks and logs posts for @life.is.beautiful_._. A JP Labs app.
It stands alone like Arth. A link to Life Orbit (the hub) is planned, not built.

- Blueprint: https://claude.ai/artifact/GywXHVkMcJpbMDDR12m5Hk
- Product spec: https://claude.ai/artifact/Gj69AWVCSwzxHKNg3YmMFL

## Run locally

```powershell
npm install
copy .env.example .env.local   # then fill in the values yourself
npm run dev
```

Open http://localhost:5173. With `MOCK_AI=1` in `.env.local`, Create returns a sample package and needs no AI key.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```

## Layout

| Folder | What it holds |
| --- | --- |
| `src/` | The app: Plan, Create, Comments, Numbers and Log tabs, settings, local database |
| `src/ui/` | Colours, fonts and small components (the JP Labs look, copied per app) |
| `src/contracts/` | Zod shapes for what the app and the server send each other |
| `netlify/functions/` | Server functions (`/api/create`), which hold the secrets |

## Plan

The card on top is the first step of one ordered list, `src/next.ts` (pure, tested): today's post, its story, the comments, then the coming
days. The rest is behind "When you have time" and "Week by week". Anything new that wants the owner's attention goes in one of these, never
in another card on Plan.

Create is one box, one line for what it becomes and when, and one button. What it writes is saved as a draft in its place on Plan and opens
on that post's page; Create itself shows and changes no written post.

A post opens on its own page (`src/components/PostPage.tsx`) in three steps: Words, Video (or Pictures), Post. Every change is saved as it
is made. What the phone makes stays in its Cache API (`src/madeFiles.ts`, the newest five); it is never uploaded.

## Reel drafts

Claude writes a reel as a draft, the owner changes it on the phone, and the phone makes the video. Nothing is uploaded.

- A draft is a JSON file in `docs/drafts/` (its fields: `src/reelDraft.ts`). It names its clips on Pixabay; the phone fetches them.
- Give it its `day` (`2027-01-01`): it is then that day's post on Plan and in the reminders. Without one it waits under "When you have time".
- Give a new draft `"tune": true`: the phone then picks the colour, each clip's darkness and the shadow from the clips, once
  (`src/draftLook.ts`). Leave it out only when the owner asked for a certain look.
- To set right a draft that is on the phone already (only when the owner asks), change its file and give it `resetAt`, the time now in
  UTC. It replaces copies older than that; the day stays, and a copy the owner had changed is kept as "(before)".
- Once it is pushed, it shows on Plan by itself (`/api/drafts`, signed in only) and syncs to the owner's devices. One that
  is there already, or was removed, is never touched, so a new version needs a new `id`. Set `createdAt` to the real time (UTC).
- Without a push: `node scratchpad/draft_link.mjs docs/drafts/<name>.json` prints a link that adds the draft when it is opened.
- A draft stands on its day (`day`). When another post or draft waits for the same day, the owner picks the one that goes out and
  the other moves to its next open day (`src/reelDays.ts`). Create passes over days that have a draft.
- In the editor the picture stays on top; the choices are in four groups: Words, Clip, Look, Finish.
- "Copy this draft for Claude" gives the changed draft back as such a link. Save it in a file and read it with `--read`.
- Each line has its own animation (`move`: rise, fade, grow, words, typed or none).
- Music goes in `public/sounds/` as `.m4a`. Only sound we may share: `good-morning-2027.m4a` is our own, made from scratch for this page.
- The letters come from Google Fonts, all under the SIL Open Font License. The clips, and the photos Socia finds for
  carousels and single pictures (`src/photos.ts`), are under the Pixabay Content License.

## License

All rights reserved. See [`LICENSE`](LICENSE).
