# Socia

Plans, writes, checks and logs posts for @life.is.beautiful_._. A JP Labs app.
It stands alone like Arth, and talks to Life Orbit (the hub) only through two small calls:
a summary Life Orbit reads, and post ideas Life Orbit sends (`src/contracts`).

- Blueprint: https://claude.ai/artifact/GywXHVkMcJpbMDDR12m5Hk
- Product spec: https://claude.ai/artifact/Gj69AWVCSwzxHKNg3YmMFL

## Run locally

```powershell
npm install
copy .env.example .env.local   # then fill in the values yourself
npm run dev
```

Open http://localhost:5173. With `MOCK_AI=1` in `.env.local`, Create returns a sample package and needs no Gemini key.

## Checks

```powershell
npm test
npm run typecheck
npm run build
```

## Layout

| Folder | What it holds |
| --- | --- |
| `src/` | The app: Plan, Create, Check, Numbers, Log tabs, settings, local database |
| `src/ui/` | Colours, fonts and small components (the JP Labs look, copied per app) |
| `src/contracts/` | Zod shapes for Create and the Life Orbit calls |
| `netlify/functions/` | Server functions (`/api/create`), which hold the secrets |

## License

All rights reserved. See [`LICENSE`](LICENSE).
