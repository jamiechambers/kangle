# Kangle

A daily Aussie word game. Help the joey hop home to Mum: find words containing today's three letters in order. Reach 20 letters across 3 hops.

Play: https://kangle.jamiechambers.online

## How it runs
- Cloudflare Worker (`src/worker.js`) serving `public/` as static assets, plus a small leaderboard API backed by D1 (`schema.sql`).
- Invite-only boards: `?g=mates`. Groups are listed in `GROUPS` in the worker.
- Deploy: `wrangler deploy`. Local: `wrangler dev` (run `wrangler d1 execute kangle --local --file schema.sql` first).

Everyday-word list derived from FrequencyWords by Hermit Dave (CC BY-SA 4.0), from OpenSubtitles. Word forms checked against /usr/share/dict/web2 and the macOS spell checker.
