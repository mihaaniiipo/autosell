# Donut Trade Desk Discord Bot

This starter bot creates seller profiles, one private Discord trade channel per seller, and a persistent SQLite trade-record history.

## Included
- `/setup` posts the panel
- `/profile` saves Minecraft username and Java/Bedrock edition
- `/trade` creates a trade record in the seller's private channel
- `/myorders` shows the seller's recent records
- `/orders` lists pending records for admins
- `/status` lets admins set Verified, Rejected, or Closed and notifies the seller
- SQLite persistence

## Not included
This is deliberately a record-keeping and manual-verification bot. It does not monitor Donut SMP, verify in-game balance changes, exchange in-game currency for real money, or send cryptocurrency.

## Setup
1. Install Node.js 20 or newer.
2. Create a Discord application and bot in the Discord Developer Portal.
3. Enable the `Server Members Intent` if prompted.
4. Invite the bot with `bot` and `applications.commands` scopes and permissions to manage channels, send messages, embed links, and read message history.
5. In your Discord server, create a category for seller trade channels and a staff role.
6. Copy `.env.example` to `.env` and fill in your values.
7. Run:

   ```bash
   npm install
   npm run deploy
   npm start
   ```

8. Run `/setup` in the channel where you want the panel.

## Security
- Never share your bot token.
- Keep `.env` private and do not upload it to GitHub.
- Give the bot only the permissions it needs.
- Back up `trades.sqlite`.
- The bot role must be above the staff role only if Discord requires it for channel management; do not grant Administrator unless absolutely necessary.

## Notes
- The bot must have `Manage Channels` permission to create private seller channels.
- Set the trade category ID to a category in the same server.
- Use a test server before deploying to your main community.
