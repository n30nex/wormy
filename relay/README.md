# Guest rooms

The arena supports a shared keyboard, public matches and private invite links.
Open `arena.html?local` for three players on one keyboard without contacting the
relay. Online matches use a same-origin WebSocket at `./ws`. The server runs the
same level, simulation and scoring scripts as the client. Closing the creator’s
tab leaves the other players in the match.

## Run locally

With Node 22.18 or newer, run these commands from the repository root.

```sh
npm ci --prefix relay --ignore-scripts
npm test --prefix relay
node relay/server.cjs --dev
```

Open [the local arena](http://127.0.0.1:19960/arena.html) in two tabs. Create
a private room in one and paste its eight-character code into the other.
Choose a name and press Enter to join. Each browser can add two more players
with E and O. The development server listens only on IPv4 loopback and
accepts the exact origin shown in the link. Set `PORT` to change its port.

## Serve behind HTTPS

Keep `relay/` outside the public document root. The backend needs
`relay/server.cjs`, its installed production dependencies and the sibling
files `js/wormy-levels.js`, `js/wormy-common.js` and `js/wormy-server.js`
from the same revision as the frontend. Run `node relay/server.cjs` under an
unprivileged service account. Set `HOST` to the internal listener address,
`PORT` to the listener port and `ORIGIN` to the exact public origin, including
the scheme and any nonstandard port, without a trailing slash or path.

Serve the game as static files. Proxy only the game directory’s `ws` endpoint
to backend `/ws`, preserving WebSocket upgrade and Origin headers. Keep the
listener private and allow the exact secure WebSocket origin in the game’s
`connect-src` policy. Backend `GET /health` returns `{"ok":true}`. Test a real
two-client game after changing proxy or content security settings.

## Lifetime and limits

The relay has no account database or voice channel. Private rooms are omitted
from the room list. Anyone holding an invite can join, so share codes only
with intended guests. Servers discard matches when everyone leaves, after a
20-second grace period for broken connections. A restart ends all matches.
The original simulation separately limits how long a disconnected worm stays
on the board. A guest’s in-memory reconnect ticket stays in its tab.

Each process admits 128 WebSockets and 24 active rooms. Each room supports
16 connections and 16 worms across all keyboards. Commands are limited to
2 KiB each and validated against the server’s player assignments. Clients
have separate limits for new connections, lobby actions, game input and
snapshot requests.
