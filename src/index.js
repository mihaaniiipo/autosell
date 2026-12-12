require('dotenv').config();
const {
  Client, GatewayIntentBits, Partials, EmbedBuilder, ActionRowBuilder,
  ButtonBuilder, ButtonStyle, ChannelType, PermissionsBitField
} = require('discord.js');
const store = require('./db');

const required = ['DISCORD_TOKEN','CLIENT_ID','GUILD_ID','ADMIN_ROLE_ID','TRADE_CATEGORY_ID'];
for (const key of required) if (!process.env[key]) throw new Error(`Missing ${key} in .env`);

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers],
  partials: [Partials.Channel]
});

function isAdmin(member) {
  return member.permissions.has(PermissionsBitField.Flags.Administrator) ||
    member.roles.cache.has(process.env.ADMIN_ROLE_ID);
}

async function ensureTradeChannel(guild, user, seller) {
  const safeName = seller.mc_username.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,16) || user.id;
  const existing = guild.channels.cache.find(c =>
    c.type === ChannelType.GuildText && c.topic === `seller:${user.id}`
  );
  if (existing) return existing;

  return guild.channels.create({
    name: `trade-${safeName}`,
    type: ChannelType.GuildText,
    parent: process.env.TRADE_CATEGORY_ID || undefined,
    topic: `seller:${user.id}`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionsBitField.Flags.ViewChannel] },
      { id: user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] },
      { id: client.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.EmbedLinks, PermissionsBitField.Flags.ReadMessageHistory] },
      ...(process.env.ADMIN_ROLE_ID ? [{ id: process.env.ADMIN_ROLE_ID, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.ReadMessageHistory] }] : [])
    ]
  });
}

async function postPanel(channel) {
  const embed = new EmbedBuilder()
    .setColor(0x7654d6)
    .setTitle('Donut SMP Trade Desk')
    .setDescription('Create a seller profile, open a private trade room, and keep a record of your trade requests.\n\nThis bot records requests only. It does not verify in-game payments or process cryptocurrency payouts.')
    .addFields(
      { name: '1. Seller profile', value: 'Use `/profile` to save your Java or Bedrock Minecraft username.' },
      { name: '2. Trade record', value: 'Use `/trade` to create a record in your private channel.' },
      { name: '3. History', value: 'Use `/myorders` to view your recent records.' }
    )
    .setFooter({ text: 'Private trade rooms are visible only to the seller and authorized staff.' });
  await channel.send({ embeds: [embed] });
}

client.once('ready', () => console.log(`Logged in as ${client.user.tag}`));

client.on('interactionCreate', async interaction => {
  try {
    if (!interaction.isChatInputCommand()) return;
    const { commandName, guild, user, member } = interaction;

    if (commandName === 'setup') {
      if (!isAdmin(member)) return interaction.reply({ content: 'Admins only.', ephemeral: true });
      await postPanel(interaction.channel);
      return interaction.reply({ content: 'Trade panel posted.', ephemeral: true });
    }

    if (commandName === 'profile') {
      const { ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
      const modal = new ModalBuilder().setCustomId('seller_profile').setTitle('Seller profile');
      const username = new TextInputBuilder().setCustomId('mc_username').setLabel('Minecraft username').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(32);
      const edition = new TextInputBuilder().setCustomId('edition').setLabel('Edition: Java or Bedrock').setStyle(TextInputStyle.Short).setPlaceholder('Java').setRequired(true).setMaxLength(10);
      modal.addComponents(new ActionRowBuilder().addComponents(username), new ActionRowBuilder().addComponents(edition));
      return interaction.showModal(modal);
    }

    if (commandName === 'trade') {
      const seller = store.getSeller(user.id);
      if (!seller) return interaction.reply({ content: 'First create your profile using `/profile`.', ephemeral: true });
      const amount = interaction.options.getString('amount', true).trim();
      const details = interaction.options.getString('details', true).trim();
      if (amount.length > 40 || details.length > 300) return interaction.reply({content:'Please shorten the amount/details.',ephemeral:true});
      const id = store.createOrder(user.id, seller.mc_username, details, amount);
      const channel = await ensureTradeChannel(guild, user, seller);
      const embed = new EmbedBuilder().setColor(0xe0a33a).setTitle(`Trade record #${id}`)
        .addFields(
          {name:'Seller',value:`<@${user.id}>`,inline:true},
          {name:'Minecraft',value:`${seller.mc_username} (${seller.edition})`,inline:true},
          {name:'Amount label',value:amount,inline:true},
          {name:'Details',value:details},
          {name:'Status',value:'Pending Verification'}
        ).setTimestamp();
      await channel.send({ embeds:[embed] });
      return interaction.reply({content:`Trade record #${id} created in ${channel}.`,ephemeral:true});
    }

    if (commandName === 'myorders') {
      const rows = store.listOrders(user.id);
      const description = rows.length ? rows.map(o => `**#${o.id}** · ${o.amount_label} · ${o.status}\n${o.description}`).join('\n\n') : 'No trade records yet.';
      return interaction.reply({ embeds:[new EmbedBuilder().setColor(0x7654d6).setTitle('Your trade history').setDescription(description)], ephemeral:true });
    }

    if (commandName === 'orders') {
      if (!isAdmin(member)) return interaction.reply({content:'Admins only.',ephemeral:true});
      const rows = store.db.prepare("SELECT * FROM orders WHERE status='Pending Verification' ORDER BY id DESC LIMIT 20").all();
      const description = rows.length ? rows.map(o => `**#${o.id}** · <@${o.user_id}> · ${o.mc_username} · ${o.amount_label}`).join('\n') : 'No pending records.';
      return interaction.reply({embeds:[new EmbedBuilder().setColor(0xe0a33a).setTitle('Pending trade records').setDescription(description)],ephemeral:true});
    }

    if (commandName === 'status') {
      if (!isAdmin(member)) return interaction.reply({content:'Admins only.',ephemeral:true});
      const id = interaction.options.getInteger('id',true);
      const value = interaction.options.getString('value',true);
      const order = store.getOrder(id);
      if (!order) return interaction.reply({content:'Record not found.',ephemeral:true});
      store.updateStatus(id,value);
      const seller = await client.users.fetch(order.user_id).catch(()=>null);
      if (seller) await seller.send(`Trade record #${id} status updated to: **${value}**.`).catch(()=>{});
      return interaction.reply({content:`Record #${id} updated to ${value}.`,ephemeral:true});
    }
  } catch (err) {
    console.error(err);
    if (interaction.isRepliable()) {
      const msg = {content:'Something went wrong. Check the bot logs.',ephemeral:true};
      if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(()=>{});
      else await interaction.reply(msg).catch(()=>{});
    }
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isModalSubmit() || interaction.customId !== 'seller_profile') return;
  try {
    const username = interaction.fields.getTextInputValue('mc_username').trim();
    const editionRaw = interaction.fields.getTextInputValue('edition').trim().toLowerCase();
    const edition = editionRaw === 'java' ? 'Java' : editionRaw === 'bedrock' ? 'Bedrock' : null;
    if (!edition) return interaction.reply({content:'Edition must be exactly Java or Bedrock.',ephemeral:true});
    if (!/^[A-Za-z0-9_ .-]{1,32}$/.test(username)) return interaction.reply({content:'That username format is not accepted.',ephemeral:true});
    const guild = await client.guilds.fetch(process.env.GUILD_ID);
    store.saveSeller(interaction.user.id, username, edition);
    const channel = await ensureTradeChannel(guild, interaction.user, {mc_username:username});
    await channel.send({embeds:[new EmbedBuilder().setColor(0x7654d6).setTitle('Seller profile saved')
      .setDescription(`Minecraft username: **${username}**\nEdition: **${edition}**\n\nThis room will contain your trade records.`)]});
    return interaction.reply({content:`Profile saved. Your private trade room is ${channel}.`,ephemeral:true});
  } catch (err) {
    console.error('Profile save failed:', err.code, err.message);
    const hint = err.code === 50013 ? 'The bot lacks Manage Channels / Manage Roles (also check the trade category permissions).'
      : err.code === 10003 || err.code === 50035 ? 'TRADE_CATEGORY_ID or ADMIN_ROLE_ID is invalid.'
      : err.code === 10004 ? 'GUILD_ID is invalid or the bot is not in that server.'
      : 'Ask an admin to check the bot logs.';
    return interaction.reply({content:`Could not save profile. ${hint}`,ephemeral:true}).catch(()=>{});
  }
});

client.login(process.env.DISCORD_TOKEN);