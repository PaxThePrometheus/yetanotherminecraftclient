<h1 align="center">yamc — Yet Another Minecraft Client</h1>

<p align="center">
  A <strong>terminal-only Minecraft Java Edition AFK client</strong> — no GUI, no graphics stack,
  no chunk meshing. Just a lightweight headless protocol client wrapped in a polished TUI
  with rounded borders, idling for hours on a few tens of MB of RAM.
</p>

<p align="center">
  <img alt="Node.js ≥18" src="https://img.shields.io/badge/Node.js-%E2%89%A518-339933?logo=nodedotjs&logoColor=white">
  <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black">
  <a href="https://www.npmjs.com/package/mineflayer"><img alt="mineflayer" src="https://img.shields.io/npm/v/mineflayer?logo=npm&logoColor=white&label=mineflayer&color=CB3837"></a>
  <a href="https://prismarine.js.org/"><img alt="Powered by PrismarineJS" src="https://img.shields.io/badge/powered%20by-PrismarineJS-8E44AD"></a>
  <img alt="Minecraft Java Edition" src="https://img.shields.io/badge/Minecraft-Java%20Edition-62B47A">
  <img alt="Platform: terminal" src="https://img.shields.io/badge/platform-terminal-1f2937?logo=windowsterminal&logoColor=white">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/PaxThePrometheus/yetanotherminecraftclient?color=yellow"></a>
</p>

```
╭──────────────────────────────────────────────────────────────────────────────────────────────────────╮
│ ▘ yamc   ● connected                   play.example.net:25565                               02:17:37 │
╰──────────────────────────────────────────────────────────────────────────────────────────────────────╯
╭─ Players 5 ───────────────╮╭─ Map  ·  loaded chunks 12 ──────────────────────────────────────────────╮
│ ▁▄█ Alex                  ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣ N ░│
│ ▁▄█ Dinnerbone      240ms ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│ ▁▄█ jeb_             91ms ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒✖░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│ ▁▄█ Notch            23ms ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│ ▁▄█ SteveAFK          5ms ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│                           ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣↑♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│                           ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│                           ││♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈☺♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
╰───────────────────────────╯│♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈≈≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
╭─ Chat ────────────────────╮│♣ -43 64 118  N ♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣≈•≈‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░♣♣♣♣♣♣‖‖♣♣▒▒░│
│ <Notch> hey               │╰─────────────────────────────────────────────────────────────────────────╯
│ <jeb_> hello there        │╭─ Telemetry ──────────────────╮╭─ Client ─────────────────╮╭─ Move ──────╮
│ · Anti-AFK enabled        ││ HP ♥♥♥♥♥♥♥♥♥  Food ◖◖◖◖◖◖◖◖  ││ RAM 63M     FPS 4.6      ││      ↑      │
│                           ││ Pos -43 64 118               ││ Heap 21/34  CPU 1%       ││    ← + →    │
│                           ││ XP lvl 30     Ping 42ms      ││ Net↓ 2.1K   Net↑ 0.4K    ││      ↓      │
│                           ││ Dim over      Clock 12:00    ││ PPS 38      Loop 2ms     ││             │
│                           ││ Plyrs 5       Up 1h02m05s    ││                          ││             │
│                           ││ AFK ON        Moves 12       ││                          ││ arrows      │
╰───────────────────────────╯╰──────────────────────────────╯╰──────────────────────────╯╰─step 12─────╯
╭──────────────────────────────────────────────────────────────────────────────────────────────────────╮
│ › type to chat · arrows ▸ move · /cmd ▸ server · .help                                               │
╰──────────────────────────────────────────────────────────────────────────────────────────────────────╯
```

## Contents

- [Features](#features)
- [Requirements](#requirements)
- [Install &amp; run](#install--run)
- [In-client controls](#in-client-controls)
- [Logging &amp; bug reports](#logging--bug-reports)
- [Version compatibility](#version-compatibility)
- [How it works](#how-it-works)
- [Notes &amp; disclaimer](#notes--disclaimer)

## Features

- **Two sign-in modes**
  - **Microsoft account** — real Xbox/Microsoft device-code login (the code +
    link appear right in the TUI). Tokens are cached in `~/.yamc/accounts`, so
    you only authorize once.
  - **Offline mode** — username only, for LAN / cracked / offline-mode servers.
- **Polished TUI**, drawn with a custom zero-dependency diff renderer:
  - **Tablist** (left, top) — players with spaced 3-bar signal meters (colored
    by quality) and right-aligned ping in ms.
  - **Chat** (left, bottom) — full server chat with original colors, scrollback.
  - **Top-down ASCII map** (focus plate) — a live radar of the loaded world:
    terrain, water/lava, trees, structures, and entities, with the bot centered
    and a facing arrow.
  - **Telemetry** (bottom) — health, food, position, XP, ping, dimension,
    in-game clock, players online, uptime, anti-AFK state, move counter.
  - **Client** performance panel (bottom) — live resource usage: RAM (RSS),
    JS heap, CPU %, render FPS, network down/up (KB/s), packets/sec, and event-
    loop lag, each color-coded by health.
  - **Move** pad (bottom-right) — a d-pad for minor manual movement; the active
    direction lights up and a step counter tracks nudges.
- **Manual movement** — arrow keys give a short directional nudge (step a block
  or two) without leaving the chat input.
- **Anti-AFK** — periodic look / swing / hop to dodge idle kicks (toggleable).
- **Auto-reconnect** with backoff, plus clean connection teardown so the server
  never thinks you're still connected after you leave.
- **Detailed file logging** for painless bug reports (see below).
- **Light** — one runtime dependency (`mineflayer`); idles at low CPU thanks to
  diff-based rendering and a throttled (~1 Hz) world scan.

## Requirements

- **Node.js 18+** (developed on 22)
- A terminal that supports **truecolor + Unicode** — Windows Terminal, iTerm2,
  Kitty, WezTerm, or most modern Linux terminals.

## Install &amp; run

```sh
npm install
npm start
```

Or, after `npm link`, just run `yamc`.

You'll get the login wizard:

1. **Server** — `host` or `host:port` (defaults to port 25565).
2. **Sign-in** — `← →` to switch between Microsoft and Offline.
3. **Username / email** — in-game name (offline) or the email used to cache your
   Microsoft token.
4. **Version** — leave **blank to auto-detect**, or pin a specific Minecraft
   version (e.g. `1.21.8`). The wizard shows the maximum version this build can
   speak and rejects anything newer. See [Version compatibility](#version-compatibility).

`Enter` advances each field; the last one connects. Your last server, username
and version are remembered in `~/.yamc/config.json`.

## In-client controls

| Input | Action |
|-------|--------|
| _type_ + `Enter` | send chat |
| `↑ ↓ ← →` | minor movement nudge (forward / back / strafe) |
| `/command` | send a command to the server (e.g. `/home`) |
| `.command` | client command (see below) |
| `PgUp` / `PgDn` | scroll chat |
| `Esc` | clear the input line / unpin chat scroll |
| `Ctrl+U` / `Ctrl+W` | clear line / delete word |
| `Ctrl+L` | force redraw |
| `Ctrl+C` | quit |

### Client commands

| Command | Action |
|---------|--------|
| `.afk` | toggle anti-AFK |
| `.reconnect` | drop and reconnect now |
| `.version [v\|auto]` | show, or pin a protocol version and reconnect (e.g. `.version 1.21.8`) |
| `.say <text>` | send chat (handy if your text starts with `.` or `/`) |
| `.log` | print the path to the current log file |
| `.clear` | clear the chat panel |
| `.help` | list commands |
| `.quit` | exit |

## Logging &amp; bug reports

Every run writes a detailed log to:

```
logs/yamc.log
```

(the previous run is kept as `logs/yamc.prev.log`). It records the session
environment (Node / library versions, OS), every connection lifecycle event
(connect, login, spawn, kick, disconnect, teardown), **all in-game chat and
system messages** (action-bar text is de-duped to avoid flooding), errors **with
full stack traces**, render failures, and any library warnings/deprecations —
all of which are also kept out of the TUI so they no longer smear across the
screen.

If you hit a bug, **grab `logs/yamc.log` and send it over.** You can find its
exact path anytime with the in-client `.log` command, and it's printed when you
quit. Microsoft emails are masked in the log; in-game names and chat are not, so
glance before sharing if that matters to you.

## Version compatibility

This client can only speak the Minecraft versions that the bundled
`minecraft-protocol` supports — currently **up to 1.21.11**. If you connect to a
server running a newer build (e.g. Minecraft's `26.x` calendar versions),
auto-detect will fail with something like:

```
No data available for version 26.1.2
```

That means the server is newer than the client can handle. The client now
**pings the server first**, logs its real version, and — if it can't speak that
version natively — automatically retries at its max supported version so a
**Via**-equipped server can translate. Options if it still won't connect:

- **Install BOTH `ViaVersion` *and* `ViaBackwards` on the server.** This is the
  usual gotcha: `ViaVersion` alone only lets *newer* clients join *older*
  servers. To let an *older* client (this one) join a *newer* server you also
  need **`ViaBackwards`** (and `ViaRewind` for 1.8-era clients). Without
  ViaBackwards you'll get an "outdated client" kick.
- **Check Via actually supports the server's version.** Bleeding-edge
  snapshots (e.g. brand-new `26.x` builds) often aren't supported by Via yet —
  check the log line `server ping` for the exact version and confirm it's on
  Via's supported list.
- **Pin a version** in the login wizard's *Version* field or with
  `.version 1.21.8` to force a specific protocol.
- **Play on a server running 1.21.11 or older** (no Via needed).
- **Update the libraries** as newer-version support lands upstream:
  ```sh
  npm update mineflayer minecraft-protocol minecraft-data
  ```

The log records the server ping, the version the client chose, and the exact
kick/disconnect reason — check `logs/yamc.log` if a connection fails.

## How it works

[`mineflayer`](https://github.com/PrismarineJS/mineflayer) (PrismarineJS) handles
the Minecraft protocol, Microsoft auth, and world/entity/chat state. Everything
you see is rendered by a small custom terminal engine in
[`src/terminal.js`](src/terminal.js) that keeps an in-memory cell buffer and
emits only the cells that changed each frame — so an idle client barely touches
the CPU.

| File | Responsibility |
|------|----------------|
| [`src/index.js`](src/index.js) | entry point; logging setup, wires login → app |
| [`src/login.js`](src/login.js) | rounded-border login wizard |
| [`src/app.js`](src/app.js) | layout, panels, bot wiring, anti-AFK, movement |
| [`src/map.js`](src/map.js) | top-down world radar |
| [`src/terminal.js`](src/terminal.js) | ANSI cell buffer, diff renderer, input |
| [`src/logger.js`](src/logger.js) | crash-safe file logger + console/stderr capture |
| [`src/config.js`](src/config.js) | remembers last server / username / version |

Run the offline layout smoke test (no server or TTY needed) with:

```sh
node test/render-test.js
```

## Notes &amp; disclaimer

- This is a normal protocol client doing legitimate, vanilla-looking actions.
  Many servers prohibit AFK automation — **check the rules of the server you
  play on.** Use it on servers where you're allowed to, e.g. your own.
- Licensed under the [MIT License](LICENSE).
