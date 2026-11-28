const { cacheUuid, getUuidCache } = require('./db');

const BASE = 'https://api.hypixel.net';
const KEY = process.env.HYPIXEL_API_KEY;

async function fetchJson(endpoint, params = {}) {
  const url = new URL(`${BASE}${endpoint}`);
  url.searchParams.set('key', KEY);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString());
  if (res.status === 401) throw new Error('API key invalid — check .env');
  if (res.status === 429) throw new Error('Rate limited — slow down');
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

async function lookupUuid(ign) {
  const cached = getUuidCache(ign);
  if (cached) return { uuid: cached.uuid, ign: cached.discord_ign || cached.ign };

  // Use Mojang's name→uuid endpoint
  const res = await fetch(`https://api.minecraftservices.com/minecraft/profile/lookup/name/${encodeURIComponent(ign)}`);
  if (!res.ok) throw new Error(`IGN "${ign}" not found`);
  const data = await res.json();
  const uuid = data.id; // no dashes — Mojang returns dashed but Hypixel wants undashed
  const cleanUuid = uuid.replace(/-/g, '');
  cacheUuid(ign, cleanUuid, ign);
  return { uuid: cleanUuid, ign: data.name };
}

async function getPlayer(uuid) {
  const data = await fetchJson('/v2/player', { uuid });
  if (!data.success || !data.player) return null;
  return data.player;
}

function extractDuels(player) {
  const d = player?.stats?.Duels;
  if (!d) return {};

  return {
    duel: {
      wins: d.wins_duel ?? 0,
      losses: d.losses_duel ?? 0,
      kills: d.kills_duel ?? 0,
      deaths: d.deaths_duel ?? 0,
      streak: d.current_winstreak_duel ?? 0,
    },
    bridge_duel: {
      wins: d.bridge_duel_wins ?? 0,
      losses: d.bridge_duel_losses ?? 0,
      kills: d.bridge_duel_kills ?? 0,
      deaths: d.bridge_duel_deaths ?? 0,
    },
    sw_duel: {
      wins: d.sw_duel_wins ?? 0,
      losses: d.sw_duel_losses ?? 0,
      kills: d.sw_duel_kills ?? 0,
      deaths: d.sw_duel_deaths ?? 0,
    },
    uhc_duel: {
      wins: d.uhc_duel_wins ?? 0,
      losses: d.uhc_duel_losses ?? 0,
      kills: d.uhc_duel_kills ?? 0,
      deaths: d.uhc_duel_deaths ?? 0,
    },
    nbd: {
      wins: d.nbd_wins ?? 0,
      losses: d.nbd_losses ?? 0,
      kills: d.nbd_kills ?? 0,
      deaths: d.nbd_deaths ?? 0,
    },
  };
}

module.exports = { lookupUuid, getPlayer, extractDuels, BASE };