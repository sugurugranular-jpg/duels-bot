require('dotenv').config();

const { Client, GatewayIntentBits, Collection, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder } = require('discord.js');
const { lookupUuid, getPlayer, extractDuels } = require('./hypixel');
const { startPolling } = require('./poller');
const {
  db, registerMember, unregisterMember, isTracked, getAllMembers,
  saveSnapshot, getLatestSnapshot, getHistory, cacheUuid
} = require('./db');

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages]
});

const COMMUNITY_ROLE = process.env.COMMUNITY_ROLE_ID;

// ─── slash commands ────────────────────────────────────────────────

client.once('ready', async () => {
  console.log(`[bot] Logged in as ${client.user.tag}`);
  console.log(`[bot] ${client.guilds.cache.size} guild(s)`);

  // Register slash commands globally (one-time, or delete them first)
  const commands = [
    new SlashCommandBuilder()
      .setName('track')
      .setDescription('Track your Duels stats over time (community only)'),

    new SlashCommandBuilder()
      .setName('untrack')
      .setDescription('Stop tracking your stats'),

    new SlashCommandBuilder()
      .setName('duels')
      .setDescription('View your latest Duels stats')
      .addUserOption(opt => opt.setName('player').setDescription('Another community member').setRequired(false)),

    new SlashCommandBuilder()
      .setName('history')
      .setDescription('View your Duels history over time')
      .addStringOption(opt => opt.setName('game').setDescription('Game mode').setRequired(false)
        .addChoices(
          { name: 'Overall Duel', value: 'duel' },
          { name: 'Bridge Duel', value: 'bridge_duel' },
          { name: 'Skywars Duel', value: 'sw_duel' },
          { name: 'UHC Duel', value: 'uhc_duel' },
          { name: 'NoBullsDuel', value: 'nbd' }
        ))
      .addIntegerOption(opt => opt.setName('days').setDescription('Number of days of history').setRequired(false)),

    new SlashCommandBuilder()
      .setName('addplayer')
      .setDescription('(Admin) Add a tracked player by IGN')
      .addStringOption(opt => opt.setName('ign').setDescription('Minecraft IGN').setRequired(true)),

    new SlashCommandBuilder()
      .setName('members')
      .setDescription('List all tracked community members'),
  ];

  await client.application.commands.set(commands);
  console.log('[bot] Slash commands registered');

  startPolling();
});

// ─── interaction handler ───────────────────────────────────────────

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  // Community role gate
  if (COMMUNITY_ROLE && !interaction.member.roles.cache.has(COMMUNITY_ROLE)) {
    return interaction.reply({ content: '🔒 This command is for community members only.', ephemeral: true });
  }

  const { commandName, options, member } = interaction;

  switch (commandName) {

    // ── /track ────────────────────────────────────────────────────
    case 'track': {
      await interaction.deferReply({ ephemeral: true });
      try {
        const ign = member.user.username; // or let them type: options.getString('ign')
        const { uuid, ign: resolvedIgn } = await lookupUuid(ign);
        registerMember(uuid, resolvedIgn, member.id);
        await interaction.editReply({ ephemeral: true, content: `✅ Tracked **${resolvedIgn}** — stats will appear in 5 minutes.` });
      } catch (err) {
        await interaction.editReply({ ephemeral: true, content: `❌ ${err.message}` });
      }
      break;
    }

    // ── /untrack ──────────────────────────────────────────────────
    case 'untrack': {
      try {
        const { uuid } = await lookupUuid(member.user.username);
        unregisterMember(uuid);
        await interaction.reply({ ephemeral: true, content: `👋 Untracked **${member.user.username}**.` });
      } catch (err) {
        await interaction.reply({ ephemeral: true, content: `❌ ${err.message}` });
      }
      break;
    }

    // ── /duels ────────────────────────────────────────────────────
    case 'duels': {
      const target = options.getUser('player') || member;
      const targetMember = client.guilds.cache.first()?.members.cache.get(target.id);
      const ign = targetMember ? targetMember.user.username : target.username;

      try {
        const { uuid } = await lookupUuid(ign);
        const embeds = [];

        const games = ['duel', 'bridge_duel', 'sw_duel', 'uhc_duel', 'nbd'];
        const gameNames = {
          duel: '⚔️ Overall Duel',
          bridge_duel: '🌉 Bridge Duel',
          sw_duel: '☁️ Skywars Duel',
          uhc_duel: '🏕️ UHC Duel',
          nbd: '🐮 NoBullsDuel',
        };

        for (const game of games) {
          const snap = getLatestSnapshot(uuid, game);
          if (!snap) continue;

          const { wins, losses, kills, deaths, streak } = snap;
          const kdr = deaths > 0 ? (kills / deaths).toFixed(2) : kills.toFixed(2);
          const wr = ((wins / (wins + losses)) * 100).toFixed(1);

          const emb = new EmbedBuilder()
            .setTitle(gameNames[game])
            .setColor(0x00ff88)
            .addFields(
              { name: 'Wins', value: `🟢 ${wins}`, inline: true },
              { name: 'Losses', value: `🔴 ${losses}`, inline: true },
              { name: 'Win Rate', value: `${wr}%`, inline: true },
              { name: 'KDR', value: kdr, inline: true },
              { name: 'Streak', value: `🔥 ${streak}`, inline: true },
              { name: 'Kills', value: `${kills}`, inline: true },
              { name: 'Deaths', value: `${deaths}`, inline: true },
            )
            .setFooter({ text: `${ign} · Updated ${new Date(snap.ts).toLocaleString()}` });

          embeds.push(emb);
        }

        if (embeds.length === 0) {
          await interaction.reply({ content: `No Duels data found for **${ign}**. They may not have played recently.` });
        } else {
          await interaction.reply({ embeds });
        }
      } catch (err) {
        await interaction.reply({ content: `❌ ${err.message}` });
      }
      break;
    }

    // ── /history ──────────────────────────────────────────────────
    case 'history': {
      const target = member;
      const targetMember = client.guilds.cache.first()?.members.cache.get(target.id);
      const ign = targetMember ? targetMember.user.username : target.username;
      const game = options.getString('game') || 'duel';
      const days = options.getInteger('days') || 7;

      try {
        const { uuid } = await lookupUuid(ign);
        const history = getHistory(uuid, game, days * 24); // 1 snapshot per 5 min = ~288/day

        if (history.length === 0) {
          return await interaction.reply({ content: `No history data yet for **${ign}** (${game}).` });
        }

        // Build a simple text chart
        const gameNames = {
          duel: 'Overall Duel', bridge_duel: 'Bridge Duel', sw_duel: 'Skywars Duel',
          uhc_duel: 'UHC Duel', nbd: 'NoBullsDuel',
        };

        let chart = `📊 **${ign}** — ${gameNames[game]} — Last ${days} day(s)\n\n`;
        chart += `| Date | Wins | Losses | Streak |\n`;
        chart += `|------|------|--------|--------|\n`;

        // Show last N entries (reverse so oldest first)
        const display = history.slice(-30).reverse();
        for (const h of display) {
          const date = new Date(h.ts).toLocaleDateString();
          chart += `| ${date} | ${h.wins} | ${h.losses} | ${h.streak} |\n`;
        }

        // Also compute total wins/losses in the period
        const totalWins = history.reduce((s, h) => s + h.wins, 0);
        const totalLosses = history.reduce((s, h) => s + h.losses, 0);
        chart += `\n📈 **Period totals:** ${totalWins}W / ${totalLosses}L (${totalLosses > 0 ? ((totalWins / (totalWins + totalLosses)) * 100).toFixed(1) : '—'}% WR)`;

        await interaction.reply({ content: chart });
      } catch (err) {
        await interaction.reply({ content: `❌ ${err.message}` });
      }
      break;
    }

    // ── /addplayer (admin) ────────────────────────────────────────
    case 'addplayer': {
      const ign = options.getString('ign');
      try {
        const { uuid, ign: resolved } = await lookupUuid(ign);
        registerMember(uuid, resolved, 'admin');
        await interaction.reply({ content: `✅ Added **${resolved}** (${uuid})` });
      } catch (err) {
        await interaction.reply({ content: `❌ ${err.message}` });
      }
      break;
    }

    // ── /members ──────────────────────────────────────────────────
    case 'members': {
      const members = getAllMembers();
      if (members.length === 0) {
        return await interaction.reply({ content: 'No tracked members yet.' });
      }
      const list = members.map(m => `• ${m.ign} (joined ${new Date(m.added_at).toLocaleDateString()})`).join('\n');
      await interaction.reply({ content: `👥 **${members.length} tracked members:**\n\n${list}` });
      break;
    }

    default:
      break;
  }
});

// ─── start ─────────────────────────────────────────────────────────

client.login(process.env.DISCORD_TOKEN);