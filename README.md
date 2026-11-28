# duels-bot

Private community Hypixel Duels stats tracker. Polls the Hypixel API every 5 minutes, stores snapshots in SQLite, and lets community members check their Duels progress over time via Discord slash commands.

## Features

- **Auto-polling** — snapshots every member's Duels stats (overall, Bridge, Skywars, UHC, NoBullsDuel) on a 5-minute cadence
- **SQLite history** — all stats are stored locally; the API key is disposable, your database is permanent
- **Discord slash commands** — `/track`, `/duels`, `/history`, `/members`, `/untrack`, `/addplayer`
- **Community role gate** — commands only work for users with a specific Discord role
- **Rate limit aware** — respects the 120 requests / 5 min limit by spacing out fetches

## Quick Start

### Prerequisites

- Node.js 18+
- A Discord bot token
- A Hypixel API key (non-expiring "Personal API Key" from [developer.hypixel.net](https://developer.hypixel.net))
- A Discord server role ID for community access

### Setup

```bash
npm install
