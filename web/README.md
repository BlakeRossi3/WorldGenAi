# Chronicler web

SvelteKit 3 + Svelte 5 + PixiJS 8. See the [root README](../README.md) and [CLAUDE.md](../CLAUDE.md).

- `src/lib/data/contract.ts` is **generated** (`chronicler types`); don't edit it by hand.
- `src/lib/render/` holds the PixiJS map renderer.
- `npm run dev` expects the engine API on `localhost:5080` (proxied at `/api`).
