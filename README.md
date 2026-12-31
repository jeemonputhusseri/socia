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

## Reel drafts

Claude writes a reel as a draft, the owner changes it on the phone, and the phone makes the video. Nothing is uploaded.

- A draft is a JSON file in `docs/drafts/` (its fields: `src/reelDraft.ts`). It names its clips on Pixabay; the phone fetches them.
- `node scratchpad/draft_link.mjs docs/drafts/<name>.json` prints a link. Opening it adds the draft to Socia: it is on Plan, under
  Reel drafts, and syncs to the owner's other devices. A draft that is there already is never overwritten, so a new version needs a new `id`.
- "Copy this draft for Claude" gives the changed draft back as such a link. Save it in a file and read it with `--read`.
- Music goes in `public/sounds/` as `.m4a`. Only sound we may share: `good-morning-2027.m4a` is our own, made from scratch for this page.
- The letters come from Google Fonts, all under the SIL Open Font License. The clips are under the Pixabay Content License.

## License

All rights reserved. See [`LICENSE`](LICENSE).
