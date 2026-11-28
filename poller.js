const { getPlayer, extractDuels } = require('./hypixel');
const { saveSnapshot, getAllMembers, isTracked } = require('./db');

const POLL_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const REQUEST_DELAY_MS = 2600; // ~120 req / 5 min

async function pollMember(member) {
  try {
    const player = await getPlayer(member.uuid);
    if (!player) {
      console.log(`[poll] No data for ${member.ign} (${member.uuid})`);
      return;
    }

    const duels = extractDuels(player);
    const ts = Date.now();

    for (const [game, stats] of Object.entries(duels)) {
      if (typeof stats.wins !== 'number') continue;
      saveSnapshot(
        member.uuid, ts, game,
        stats.wins, stats.losses,
        stats.kills, stats.deaths,
        stats.streak ?? 0,
        JSON.stringify(stats)
      );
    }

    console.log(`[poll] ✓ ${member.ign} — ${Object.keys(duels).length} games updated`);
  } catch (err) {
    console.error(`[poll] ✗ ${member.ign}: ${err.message}`);
  }
}

async function pollAll() {
  console.log(`[poll] Starting batch — ${getAllMembers().length} members`);
  const members = getAllMembers();

  for (const member of members) {
    if (!isTracked(member.uuid)) continue;
    await pollMember(member);
    if (members.length > 30) {
      await new Promise(r => setTimeout(r, REQUEST_DELAY_MS));
    }
  }
}

function startPolling() {
  pollAll(); // immediate first run
  setInterval(pollAll, POLL_INTERVAL_MS);
}

module.exports = { startPolling };