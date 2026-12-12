
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits,
  Events,
} = require("discord.js");

const fs = require("fs");
const path = require("path");

// ================= CONFIG =================

const TOKEN = process.env.DISCORD_TOKEN || process.env.TOKEN;
const GUILD_ID = process.env.GUILD_ID;
const PANEL_CHANNEL_ID = process.env.PANEL_CHANNEL_ID;
const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID;

if (!TOKEN || !GUILD_ID || !PANEL_CHANNEL_ID || !ADMIN_ROLE_ID) {
  throw new Error(
    "Missing DISCORD_TOKEN, GUILD_ID, PANEL_CHANNEL_ID or ADMIN_ROLE_ID in environment variables."
  );
}

const START_PRICE = 12;
const MIN_SELL_B = 0.55;
const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "market.json");

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch {
    return {
      listings: [],
      orders: [],
      settings: {},
      panelMessageId: null,
    };
  }
}

let db = loadDB();

function saveDB() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function formatB(value) {
  return `${Number(value).toLocaleString("en-US", {
    maximumFractionDigits: 3,
  })}B`;
}

function isAdmin(member) {
  return member?.roles?.cache?.has(ADMIN_ROLE_ID) ||
    member?.permissions?.has(PermissionFlagsBits.Administrator);
}

// ================= CLIENT =================

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
  ],
  partials: [Partials.Channel],
});

// ================= MARKETPLACE =================

function activeListings() {
  return db.listings.filter(
    x => x.status === "approved" && x.stock > 0
  );
}

function createPanel() {
  const listings = activeListings();

  const total = listings.reduce((sum, x) => sum + x.stock, 0);

  const sellers = new Set(listings.map(x => x.sellerId)).size;

  const cheapest = listings.length
    ? Math.min(...listings.map(x => x.price))
    : START_PRICE;

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle("🍩 DONUT SMP | MARKETPLACE")
    .setDescription(
      "Buy and sell Donut SMP balances securely.\n\n" +
      "Select an option below to continue."
    )
    .addFields(
      {
        name: "💰 Available Balance",
        value: `**${formatB(total)}**`,
        inline: true,
      },
      {
        name: "👥 Active Sellers",
        value: `**${sellers}**`,
        inline: true,
      },
      {
        name: "📦 Active Listings",
        value: `**${listings.length}**`,
        inline: true,
      },
      {
        name: "🏷️ Starting Price",
        value: `**$${cheapest}/B**`,
        inline: true,
      },
      {
        name: "🛒 Available Stock",
        value: listings.length
          ? listings.slice(0, 10).map(x =>
              `• <@${x.sellerId}> — **${formatB(x.stock)}** | **$${x.price}/B**`
            ).join("\n")
          : "No approved listings available.",
        inline: false,
      }
    )
    .setFooter({ text: "Donut SMP Marketplace • Live Stock" })
    .setTimestamp();

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("market_sell")
      .setLabel("SELL")
      .setEmoji("💰")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId("market_orders")
      .setLabel("ORDERS")
      .setEmoji("📦")
      .setStyle(ButtonStyle.Primary),

    new ButtonBuilder()
      .setCustomId("market_profile")
      .setLabel("MY PROFILE")
      .setEmoji("👤")
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId("market_settings")
      .setLabel("SETTINGS")
      .setEmoji("⚙️")
      .setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId("market_refresh")
      .setLabel("REFRESH MARKET")
      .setEmoji("🔄")
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row1, row2] };
}

async function refreshPanel(guild) {
  const channel = await guild.channels.fetch(PANEL_CHANNEL_ID);
  if (!channel?.isTextBased()) return;

  if (db.panelMessageId) {
    try {
      const message = await channel.messages.fetch(db.panelMessageId);
      await message.edit(createPanel());
      return;
    } catch {}
  }

  const message = await channel.send(createPanel());
  db.panelMessageId = message.id;
  saveDB();
}

// ================= SELL MODAL =================

function sellModal() {
  const modal = new ModalBuilder()
    .setCustomId("sell_submit")
    .setTitle("Create Marketplace Listing");

  const item = new TextInputBuilder()
    .setCustomId("item")
    .setLabel("Item / Balance Name")
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(50);

  const stock = new TextInputBuilder()
    .setCustomId("stock")
    .setLabel("Available Quantity (Billions)")
    .setPlaceholder("Example: 2.5")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const price = new TextInputBuilder()
    .setCustomId("price")
    .setLabel("Price per Billion ($)")
    .setPlaceholder("Example: 12")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const ign = new TextInputBuilder()
    .setCustomId("ign")
    .setLabel("Minecraft IGN")
    .setStyle(TextInputStyle.Short)
    .setRequired(true);

  const proof = new TextInputBuilder()
    .setCustomId("proof")
    .setLabel("Stock Proof Image URL (optional)")
    .setStyle(TextInputStyle.Short)
    .setRequired(false);

  modal.addComponents(
    new ActionRowBuilder().addComponents(item),
    new ActionRowBuilder().addComponents(stock),
    new ActionRowBuilder().addComponents(price),
    new ActionRowBuilder().addComponents(ign),
    new ActionRowBuilder().addComponents(proof)
  );

  return modal;
}

// ================= THREADS =================

async function createReviewThread(interaction, listing) {
  const channel = interaction.channel;

  if (!channel?.isTextBased() || !channel.threads) {
    throw new Error("Panel channel must support threads.");
  }

  const thread = await channel.threads.create({
    name: `review-${listing.id}`,
    type: ChannelType.PrivateThread,
    invitable: false,
    autoArchiveDuration: 1440,
    reason: "New seller listing review",
  });

  await thread.members.add(listing.sellerId);

  const embed = new EmbedBuilder()
    .setColor(0xFEE75C)
    .setTitle("📋 NEW SELLER LISTING")
    .setDescription("A seller has submitted a listing for approval.")
    .addFields(
      { name: "Seller", value: `<@${listing.sellerId}>`, inline: true },
      { name: "Minecraft IGN", value: listing.ign, inline: true },
      { name: "Item", value: listing.item, inline: true },
      { name: "Stock", value: formatB(listing.stock), inline: true },
      { name: "Price", value: `$${listing.price}/B`, inline: true },
      { name: "Minimum", value: formatB(MIN_SELL_B), inline: true },
      { name: "Stock Proof", value: listing.proof || "Not provided" }
    )
    .setTimestamp();

  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`approve_${listing.id}`)
      .setLabel("APPROVE")
      .setStyle(ButtonStyle.Success),

    new ButtonBuilder()
      .setCustomId(`reject_${listing.id}`)
      .setLabel("REJECT")
      .setStyle(ButtonStyle.Danger)
  );

  await thread.send({
    content: `<@&${ADMIN_ROLE_ID}>`,
    embeds: [embed],
    components: [buttons],
    allowedMentions: { roles: [ADMIN_ROLE_ID] },
  });

  listing.threadId = thread.id;
}

// ================= INTERACTIONS =================

client.on(Events.InteractionCreate, async interaction => {
  try {
    if (interaction.isButton()) {
      const id = interaction.customId;

      if (id === "market_sell") {
        return interaction.showModal(sellModal());
      }

      if (id === "market_refresh") {
        await interaction.deferUpdate();
        await refreshPanel(interaction.guild);
        return;
      }

      if (id === "market_profile") {
        const mine = db.listings.filter(
          x => x.sellerId === interaction.user.id
        );

        const embed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle("👤 YOUR SELLER PROFILE")
          .setDescription(
            mine.length
              ? mine.map(x =>
                  `**${x.item}** — ${formatB(x.stock)} — $${x.price}/B — ${x.status}`
                ).join("\n")
              : "You have no listings yet."
          );

        return interaction.reply({
          embeds: [embed],
          ephemeral: true,
        });
      }

      if (id === "market_settings") {
        return interaction.reply({
          content: "⚙️ Seller settings\n\nYour listings and profile are managed through this marketplace.",
          ephemeral: true,
        });
      }

      if (id === "market_orders") {
        const mine = db.orders.filter(
          x => x.buyerId === interaction.user.id ||
               x.sellerId === interaction.user.id
        );

        const embed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle("📦 YOUR ORDERS")
          .setDescription(
            mine.length
              ? mine.map(x =>
                  `**Order #${x.id}** — ${formatB(x.quantity)} — ${x.status}`
                ).join("\n")
              : "No orders found."
          );

        return interaction.reply({
          embeds: [embed],
          ephemeral: true,
        });
      }

      // Admin approval
      if (id.startsWith("approve_") || id.startsWith("reject_")) {
        if (!isAdmin(interaction.member)) {
          return interaction.reply({
            content: "❌ Only authorized admins can review listings.",
            ephemeral: true,
          });
        }

        const [action, listingId] = id.split("_");
        const listing = db.listings.find(x => x.id === listingId);

        if (!listing || listing.status !== "pending") {
          return interaction.reply({
            content: "This listing is no longer pending.",
            ephemeral: true,
          });
        }

        listing.status = action === "approve" ? "approved" : "rejected";
        listing.reviewedBy = interaction.user.id;

        saveDB();

        await interaction.update({
          content: action === "approve"
            ? "✅ Listing approved."
            : "❌ Listing rejected.",
          embeds: interaction.message.embeds,
          components: [],
        });

        const guild = interaction.guild;

        if (action === "approve") {
          const seller = await guild.members.fetch(listing.sellerId);

          const dm = new EmbedBuilder()
            .setColor(0x57F287)
            .setTitle("✅ LISTING APPROVED")
            .setDescription(`Your listing for **${listing.item}** is approved.`);

          await seller.send({ embeds: [dm] }).catch(() => {});
        } else {
          const seller = await guild.members.fetch(listing.sellerId);
          await seller.send("Your marketplace listing was rejected.").catch(() => {});
        }

        await refreshPanel(guild);
        return;
      }
    }

    // Listing submission
    if (interaction.isModalSubmit() &&
        interaction.customId === "sell_submit") {

      await interaction.deferReply({ ephemeral: true });

      const item = interaction.fields.getTextInputValue("item").trim();
      const stock = Number(interaction.fields.getTextInputValue("stock"));
      const price = Number(interaction.fields.getTextInputValue("price"));
      const ign = interaction.fields.getTextInputValue("ign").trim();
      const proof = interaction.fields.getTextInputValue("proof").trim();

      if (
        !item ||
        !ign ||
        !Number.isFinite(stock) ||
        !Number.isFinite(price) ||
        stock < MIN_SELL_B ||
        price < START_PRICE ||
        price > 100000 ||
        stock > 1000000000
      ) {
        return interaction.editReply(
          `❌ Invalid details. Minimum stock is ${MIN_SELL_B}B and minimum price is $${START_PRICE}/B.`
        );
      }

      if (proof && !/^https:\/\/\S+$/i.test(proof)) {
        return interaction.editReply("❌ Stock proof must be a valid HTTPS URL.");
      }

      const duplicate = db.listings.some(
        x => x.sellerId === interaction.user.id &&
             x.status === "pending"
      );

      if (duplicate) {
        return interaction.editReply(
          "You already have a listing waiting for approval."
        );
      }

      const listing = {
        id: `${Date.now()}-${interaction.user.id}`,
        sellerId: interaction.user.id,
        item,
        stock,
        price,
        ign,
        proof,
        status: "pending",
        createdAt: new Date().toISOString(),
      };

      db.listings.push(listing);
      saveDB();

      try {
        await createReviewThread(interaction, listing);
        saveDB();
      } catch (error) {
        listing.status = "pending";
        saveDB();
        console.error("Thread creation failed:", error);
        return interaction.editReply(
          "Listing saved, but review thread could not be created. Check bot permissions."
        );
      }

      return interaction.editReply(
        `✅ Listing submitted!\n📋 Your private review thread has been created.\nStatus: Pending approval.`
      );
    }
  } catch (error) {
    console.error("Interaction error:", error);

    if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: "Something went wrong. Please try again.",
        ephemeral: true,
      }).catch(() => {});
    }
  }
});

// ================= STARTUP =================

client.once(Events.ClientReady, async readyClient => {
  console.log(`Logged in as ${readyClient.user.tag}`);

  const guild = await client.guilds.fetch(GUILD_ID);
  await refreshPanel(guild);

  console.log("🍩 Donut Marketplace is ready!");
});

client.login(TOKEN);
