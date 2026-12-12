require('dotenv').config();
const { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');

const commands = [
  new SlashCommandBuilder().setName('setup').setDescription('Post the seller setup panel').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('profile').setDescription('Open or update your Minecraft profile'),
  new SlashCommandBuilder().setName('trade').setDescription('Create a trade record')
    .addStringOption(o => o.setName('amount').setDescription('Trade amount label, e.g. 550M').setRequired(true))
    .addStringOption(o => o.setName('details').setDescription('Short details for this trade').setRequired(true)),
  new SlashCommandBuilder().setName('myorders').setDescription('View your recent trade records'),
  new SlashCommandBuilder().setName('orders').setDescription('Admin: view recent pending records').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName('status').setDescription('Admin: update a trade record')
    .addIntegerOption(o => o.setName('id').setDescription('Trade record ID').setRequired(true))
    .addStringOption(o => o.setName('value').setDescription('New status').setRequired(true)
      .addChoices(
        {name:'Pending Verification',value:'Pending Verification'},
        {name:'Verified',value:'Verified'},
        {name:'Rejected',value:'Rejected'},
        {name:'Closed',value:'Closed'}
      ))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
].map(c => c.toJSON());

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
(async () => {
  await rest.put(Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID), { body: commands });
  console.log('Slash commands deployed.');
})().catch(console.error);