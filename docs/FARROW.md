# Project Farrow: what changed

Branch `farrow/refactor`. Three goals: clean up the code and make it more efficient,
give every command a slash version on the way to retiring prefix commands, and move
server configuration from commands to the web dashboard.

## Deploying

1. Stop the bot.
2. `git checkout farrow/refactor`, then `npm install`. Unused packages were removed
   and `package-lock.json` was regenerated.
3. Back up the database, then run `npm run migrate -- --dry-run` to see what
   will move, followed by `npm run migrate`. Run it once for each bot mode you use
   (prod and dev/test use separate collections). See "Data changes" below.
4. In the Discord developer portal, make sure the dashboard app (`dashboard.clientid`)
   has `<fullredirecturl>/dash/login` as an OAuth2 redirect. Add
   `http://localhost:8080/dash/login` too if you use `devmode`.
5. Run `npm test` to load every command and build every slash command without logging in.
6. `npm start`. Slash commands are bulk-overwritten on start, which also removes
   the old config commands (`/welcomer`, `/logging`, ...) from Discord.

If anything goes wrong, `git checkout main` takes you back. The migration leaves
`cases`/`levelmembers` collections behind but `main` doesn't read them. To roll
back after migrating, restore the backup or run the migration with `--keep-old`
in the first place.

## Commands

All commands except developer commands now work as both slash and prefix commands,
from a single implementation (`tools/PhoenixCommand.js`). Previously most commands
had two copies of their logic, and 35 commands had no slash version.

New slash commands, which used to be prefix-only:

- `/mod kick`, `/mod mute`, `/mod unmute`, `/mod shadowban`, `/mod unshadowban`, and `/verify`
- `/utilities banner`, `/utilities ran`, `/utilities serveravatar`
- `/help`, with autocomplete, and `/dashboard`

Group membership is declared on each command (`slash: { group: "mod" }`), and
`/mod`, `/utilities`, `/userdb` and `/stats` build themselves from those commands.
There is no hand-written list of subcommands and options to keep in sync anymore.

The context menus "Translate message", "Translate message (DeepL)" and "Time for user"
are now normal registered commands, instead of being registered by hand with raw REST
calls on every start.

Prefix commands still work. Each user sees a small note at most once a day
pointing them to the slash version (`prefixDeprecation` in config.json). Servers can
turn prefix commands off completely on the dashboard (General → Prefix commands).

Smaller command changes:

- Server settings commands are gone: `welcomer`, `goodbye`, `logging`, `logignore`,
  `muterole`, `shadowbanrole`, `override`, `toggle`, `prefix`, `punishment-system`,
  `rolemenu`, `starboard`, `verification`, `autokick`, `minimumage` and `appeals-link`.
  Their names are now aliases of `dashboard`, so `=welcomer` replies with a link to
  the right dashboard page.
- `role whitelist`, `tag lock` and the leveling settings (`toggle`, `set_message`,
  `set_background`, `set_embeds`, `rewards`) moved to the dashboard.
  `leveling rank`, `leaderboard`, `set_level`, `clear` and the new `clear_all`
  (with a confirmation) stay as commands.
- `verify <member>` is a proper command for manually verifying someone. The old
  `verification verify` subcommand checked the manager role backwards and never worked.
- `/addemoji`: the separate `url` option was merged into `emoji`, which accepts either.
- `/userdb set` from a prefix command replies with a button that opens the form.
- `stats about` now counts servers across all clusters.

## Dashboard

The old dashboard was half-built and turned off. It has been replaced by a React app
at `/dash` (source in `frontend/src`, built output committed in `frontend/dist`).

- Log in with Discord. Sessions are random tokens in an HttpOnly, SameSite cookie,
  stored hashed in MongoDB with a 7-day expiry. The old version matched logins by IP
  address plus hostname, so people sharing an IP could end up in each other's session.
- Changes need the Manage Server permission in that server, checked on every request
  against the user's live server list. They also need a custom request header,
  which protects against CSRF.
- Pages: General, Bot profile, Moderation, Cases, Logging, Join gate, Automod,
  Discord AutoMod, Welcome & goodbye, Verification, Role menus, Embeds, Starboard,
  Leveling, Levels and Tags.
- Settings are described once in `web/spec.js`. The API validates every value against
  that description: channels and roles must exist in the server, and roles the bot
  can't hand out are refused. The frontend draws its forms from the same description.
- Role menus and the verification panel are posted from the dashboard.
- Cases can be browsed and filtered, their reasons edited and warnings pardoned.
  The mod-log message is updated to match.
- The dashboard talks to Discord over REST, so it works for servers on every cluster
  and in dashboard-only mode.

## Data changes

Moderation cases (`infractions`) and leveling progress (`leveling.users`) used to be
arrays inside each server's settings document. Every settings read loaded all of them,
leveling rewrote the whole document on every message, and large servers would
eventually hit MongoDB's 16 MB document limit. Case numbers were `array length + 1`,
so two moderators acting at once could get the same number.

- `tools/models/Case.js`: one document per case. Case numbers come from an atomic
  counter (`tools/models/Counter.js`).
- `tools/models/LevelMember.js`: one document per member per server. XP is added with
  a single atomic update. Leaderboards and ranks are database queries, so the whole
  list is never loaded into memory.
- `scripts/migrate-v2.js` copies the data over. Cases that shared a number are
  renumbered after the highest one, and the script reports how many. It then removes
  the old arrays. It is safe to run more than once. On start, the bot logs a
  warning if any server still has old-style data.

## Efficiency

- **Logging webhooks:** every logged event called `fetchWebhooks()`, an API request.
  Webhooks are now cached per channel and refreshed only when a channel's webhooks
  change or a send fails.
- **Message edits:** the edit logger fetched every partial edited message from the API
  before checking whether logging was on. Link embeds loading count as edits, so this
  happened constantly.
- **Starboard:** it fetched the reaction and the message from the API for every
  reaction anywhere. Settings and the emoji are now checked first, and posted stars
  are remembered instead of searching the last 100 starboard messages each time.
- **Prefix lookup:** this ran an uncached database query on every message. It now
  reads two fields through the Redis cache.
- **Autokick:** every role change listed every pending job in Redis. Scheduled tasks
  now have predictable ids and are cancelled directly. Temp bans work the same way.
- **Leveling:** role rewards only call the API when a role actually needs adding or
  removing.
- **Dependencies:** removed packages that were unused or duplicated: `npm`,
  `install`, the package depending on itself, `sequelize`, `translate`,
  `text-language-detector`, `imgur`, `google-auth-library`, `node-reverse-image-search`,
  `os-utils`, `moment` (moment-timezone includes it), `discord-interactions`,
  `@discordjs/discord.js`, `@discordjs/rest`, `discord-api-types`, `@dbd-soft-ui/shards`,
  `body-parser`, `bent` and `node-fetch` (Node's built-in fetch replaces the last two).
- **Database debug logging:** MongoDB query logging is off in production (`MONGO_DEBUG`
  can turn it on).
- **Duplicated code:** the 17 near-identical error listeners, 14 log listeners and 9
  moderation commands now share helpers (`tools/errorReporter.js`, `tools/logging.js`,
  `tools/moderation.js`).

## Bugs fixed along the way

- **User updates:** `userUpdate` looped forever (`for (i = 0; guilds.size; i++)`), so
  every username or avatar change left a loop running every 500 ms until restart.
- **Verification:** with verification logs turned on, verifying crashed (undefined
  `member`/`webhookFetch`). It then told people the role couldn't be given, even after
  it had been given.
- **Disabled commands:** commands disabled in a server still ran, because the
  precondition was missing a `return`.
- **Leaving a server:** `guildDelete` crashed every time (it called `.find()` on a promise).
- **Staging check:** the "let the staging bot handle this server" check compared
  `client.id`, which doesn't exist, so it never applied. It now works and is cached.
- **Mod DMs:** messages to moderated members weren't awaited, so "User was not notified"
  was random, and kick DMs could arrive after the kick.
- **Website:** the HTTPS redirect and body parser were registered after the routes, so
  they never ran.
- **Embeds:** deleting a saved embed never saved.
- **UserDB:** the YouTube handle was checked against the Twitter field.
- **Durations:** bad durations on slash commands (like `/mod ban duration:soon`)
  silently became permanent. They're now rejected.
- **Server info:** `/server_info server:<id>` returned "not found" for servers that
  existed. The emoji limit for boost level 1 was also wrong.
- **User info:** the prefix version showed whether someone was banned to anyone, not
  just people with Ban Members.
- **AFK:** setting `afk` with a prefix command could clear it again straight away.
- **Leveling:** no-XP roles and channels and the XP rate settings existed but were
  ignored. They're now used.
- **Removed:** dead and broken files: the old EJS dashboard, `routers/interactions.js`,
  the disabled server-report handlers, `tools/tempPunishments.js`,
  `tools/InfractionSchema.js` and every `*.old` file.

## Part two: dashboard fixes, automod and the new website

### Bugs fixed

- **Rank card background couldn't be uploaded.** The public API router parsed JSON
  for every request on the site, with a 100 KB limit, so uploads were rejected before
  the dashboard saw them. Images are now sent as raw bodies (up to 8 MB) and only the
  route that needs JSON parses it.
- **Prefix settings did nothing in test mode.** The prefix lookup returned the testing
  prefix before reading the server's settings, so turning prefixes on or off, or
  changing the prefix, had no effect. Each mode now has a default prefix (`=` prod,
  `==` dev, `===` test) and the server's own setting always wins. Note that dev and
  test share the staging collection, so a staging server that saved `==` answers to
  `==` in test mode too.

### Dashboard additions

- **Embeds:** the `/embed` builder on the web, with a live Discord-style preview
  (markdown, mentions, fields, images, footer, timestamp). Save, load, delete and send
  to a channel. Saved embeds are the same ones `/embed` loads.
- **Levels:** search everyone's level by name or user ID, edit level and XP, delete
  someone's level, give a level to someone new, or reset the whole server (type the
  server's name to confirm).
- **Bot profile:** change Phoenix's nickname and server avatar (PNG, JPEG, GIF or WebP)
  for one server. Server log webhooks now post with that name and avatar too
  (`webhookIdentity` in `tools/logging.js`). Discord doesn't allow "discord" or
  "clyde" in webhook names, so those fall back to the bot's normal name.
- **Join gate:** minimum account age and autokick moved here from the Automod page.

### Automod

- **Message filters** (`tools/automod.js`, `tools/automodRun.js`): spam, repeated
  messages, server invites (the server's own invites can be allowed), links (with an
  allow list), mass mentions, capital letters, blocked words (catches look-alike
  spellings like "h3ck", `*word*` matches inside words), emoji spam and walls of text.
  Each filter deletes the message and can also warn, mute, kick or ban, with a
  duration for mutes and bans. Edited messages are checked too.
- Moderators (Manage Messages, Kick, Ban or Moderate Members) are skipped unless
  turned off, people with Manage Server always are, and roles and channels or
  categories can be ignored. The same applies to Discord AutoMod punishments. Phoenix can post a short note
  saying why a message was removed, deleted after a few seconds.
- A member is punished at most once every 10 seconds, so a spam burst becomes one
  mute instead of six. Spam bursts are deleted as a whole.
- **Discord AutoMod:** link any of the server's AutoMod rules to a warn, mute, kick or
  ban (`listeners/automod/discordAutomod.js`). Discord blocks the message as usual and
  Phoenix adds the punishment. One rule break sends several events, so they're
  combined into one.
- Punishments made by automod and the punishment system share `tools/punish.js`:
  they open a case with Phoenix as the moderator, DM the member and post to the mod
  log, like a moderator's command would. `warn` uses the same punishment system code.
- Every automod action is logged to the Automod log channel.
- **Timed mutes with the mute role now end.** Mutes longer than Discord's 28-day
  timeout (or when Phoenix can't time someone out) use the mute role, which nothing
  used to remove. A new `tempMute` scheduled task takes it off and closes the case.
  This also fixes `/mod mute` with long durations; `/mod unmute` cancels the task.

### Website

The EJS website was replaced by a React site in the same app as the dashboard
(`frontend/`, formerly `dashboard/`). The dashboard's code is split into its own file,
so the public pages don't download it.

- **Home:** a new landing page with an animated pretend Discord channel showing
  leveling, automod, moderation, welcome messages and translation, plus live server,
  member and command counts.
- **Commands:** built from the loaded commands (`tools/commandCatalog.js`), so it's
  never out of date. Search, filter by category and copy usage. In dashboard-only mode
  the website reads `data/commands.json`, which the bot writes when it starts.
- **Public leaderboards:** `/leaderboard/<server id>` shows the top 100 with a podium.
  It's public for servers with leveling turned on, unless they turn it off
  (Leveling → Public leaderboard). Unknown server ids are answered from the database
  without asking Discord, and visitors are rate limited. `/leveling leaderboard`
  now shows the top 5 and links to the page, or the old paged embeds when the
  leaderboard is private.
- **UserDB profiles** (`/u/<id>`) with a live clock in the person's time zone, the
  time zone finder, the API docs (with a tester), terms, privacy policy, the invite
  success page and a 404 page.
- New public API routes in `routers/public.js`: `/api/public/stats`,
  `/api/public/commands`, `/api/public/leaderboard/:id` and `/api/public/userdb/:id`.
  The existing UserDB API routes are unchanged.
- Removed: `views/`, `routers/userdb.js`, and the `ejs`, `bootstrap`,
  `bootstrap-select` and `jquery` packages. The API page's clicker easter egg was not
  carried over (it's in the git history).

### Deploying part two

1. `npm install` (four packages were removed).
2. In the Discord developer portal nothing new needs turning on: the AutoMod
   intent isn't privileged. Phoenix needs the **Manage Server** permission in a
   server to see its AutoMod rules and receive AutoMod events.
3. `npm run build:web` only if you change `frontend/src`. The built site is committed.
4. `npm test`, then restart the bot.

## Part three: placeholders, message features and the send queue

### Placeholders

One placeholder system (`tools/placeholders.js`) now covers welcome and goodbye
messages, level-up messages, tags, embeds, autoresponses, timed messages and sticky
messages. New placeholders: `{{avatar}}`, `{{serveravatar}}`, `{{servericon}}`,
`{{serverbanner}}`, `{{channel}}`, `{{channelname}}`, `{{date}}`, `{{time}}` and
`{{datetime}}`, alongside the old ones.

- `{{date}}` and `{{time}}` use Discord timestamps, so everyone sees their own time
  zone. In places Discord shows text as is (embed titles, author names, footers) they
  fall back to plain UTC.
- Image placeholders work in an embed's image, thumbnail and icon boxes. Text that
  gets too long once filled in is cut to Discord's limits instead of failing.
- Member placeholders are empty in timed and sticky messages, which aren't about
  anyone.
- The dashboard has a Placeholders button on every page that uses them. The embed
  editor highlights placeholders in its preview and shows the real images for image
  placeholders. The `/embed` builder in Discord keeps placeholder links when saving.

### New features

- **Autoresponses** (dashboard → Autoresponses, up to 100): reply when a message
  contains a phrase, a whole word, matches exactly, starts with it, or matches a regex.
  Each one waits 15 seconds per channel after it fires. They can reply or just post,
  be limited to channels, and have a saved embed. Regexes are checked when saved
  (refusing ones that are likely to be slow) and run in a separate thread with a
  100 ms limit (`tools/regexWorker.js`), so a bad regex can't freeze the bot. One
  that times out is turned off until the next restart. They don't answer prefix
  commands, messages automod is removing, or the honeypot channel.
- **Timed messages** (up to 25): posted every so often (5 minutes to 30 days), with an
  option to skip a round when nobody talked since the last one. Timers survive
  restarts (`tools/models/TimedState.js`).
- **Sticky messages** (one per channel, up to 25): when people talk, Phoenix deletes
  its old copy and posts it again, at most once per cooldown (5 seconds or more).
  Bots and webhooks don't count as talking, so two sticky bots can't loop. The last
  copy is remembered across restarts (`tools/models/StickyState.js`).
- **Tags with embeds:** tags can have a saved embed attached, and can be edited on
  the dashboard. Saved embeds that tags or messages use can't be deleted until they're
  removed from those (on the dashboard and in `/embed`).
- **Role XP multipliers** (Leveling page): if a member has several roles with
  multipliers, the biggest one counts. 0 stops them earning XP.
- **Bot banner and bio** on the Bot profile page, next to the nickname and avatar.
  Discord doesn't send the bio back, so the dashboard remembers what was last set.
- **Honeypot channel** (Automod page): anyone except moderators who posts there has
  the message deleted and is kicked, shadowbanned or banned, and it's logged. It can
  also delete their messages from the past hour (kicks become a quick ban and unban).
  A button posts a warning in the channel.
- **Join gate:** kick new members who still have Discord's default avatar.
- **Dashboard search:** a search bar at the top of every server page finds settings
  by name or description and jumps to them. Press `/` or Ctrl+K to use it. The
  sidebar is grouped into Setup, Moderation, Messages and Community.
- **Unused commands:** when the bot starts, cluster 0 removes slash commands and
  context menus Discord still has that no longer exist in the code
  (`listeners/internal/commandCleanup.js`). Guild-only commands are checked in the
  servers listed under `commandGuilds` in config.json.

### Send queue

Everything Phoenix posts on its own (logs, welcome and level-up messages, starboard,
automod notes, autoresponses, timed and sticky messages) goes through
`tools/queue.js`. It keeps the cluster under its share of Discord's global limit,
takes turns between channels so one busy server can't hold up the rest, keeps each
channel's messages in order, and drops the oldest waiting messages for a channel if
it falls far behind. Command replies don't use it, since people are waiting for them.

Server log entries for the same channel are grouped into one message (up to 10
embeds) for a moment, so a purge or a raid takes a handful of requests instead of
hundreds. If a grouped message fails, its entries are sent one by one. Logs can wait
in the queue much longer than other messages before anything is dropped. A warning is
logged if the bot ever hits Discord's global rate limit.

### Website

- The staging banner and staging logo are gone.
- The "your" clicker is back on the API page: click "your" in the VanityDB section.

### Deploying part three

`npm install` isn't needed (no new packages). Run `npm test`, then restart. New
collections (`stickystates`, `timedstates`) are created automatically.

## Part four: UserDB on the website, AFK, Plus, audit log and reminders

### User app fix

`/translate`, `/userdb timefor`, `/userdb pronouns` and the other commands that work
outside servers failed when Phoenix was installed as a user app. Sapphire checked the
bot's own permissions (Send Messages and so on) against the interaction, and outside a
server Phoenix has none, even though an interaction reply doesn't need them.
`PhoenixCommand` now drops those reply-only permissions for commands that aren't
server-only, so they run in DMs, group DMs and servers Phoenix isn't in. Commands that
still need a real permission (like Manage Messages) keep it.

### UserDB on the website

`/userdb` on the website lets people set their time zone, pronouns, about text and
socials after logging in with Discord. The time zone box suggests the zone the browser
reports and shows a live clock, so it's easy to tell it's right. There's also a
toggle for private replies to app commands, a button to clear an AFK status, and
"Delete my UserDB data", which removes the whole record. `/userdb set` now links to
the page instead of opening a form in Discord.

### AFK messages (server dashboard)

New **Community > AFK** page:

- Turn AFK notices on or off for the server.
- The message sent when someone mentions an AFK member, with placeholders and an
  optional saved embed. `{{afkreason}}` is the reason and `{{afksince}}` is how long
  ago they went AFK. The other placeholders describe the AFK member.
- Whether to welcome people back when they talk again, and what that says. Their
  status is cleared either way.

AFK notices never ping anyone. The welcome back message only pings the person
returning.

### Phoenix Plus on the dashboard

**Setup > Phoenix Plus** shows each limit, how much the server uses, the free limit
and the Plus limit, with a link to buy Plus in Discord. Lists on the dashboard show
"X of Y used" and link to the Plus page when they're full. Limits live in
`tools/limits.js`:

| | Free | Plus |
|---|---|---|
| Role menus | 3 | 20 |
| Tags | 25 | 500 |
| Saved embeds | 15 | 100 |
| Autoresponses | 25 | 100 |
| Timed messages | 5 | 25 |
| Sticky messages | 5 | 25 |

Autoresponses, timed and sticky messages had one flat cap before; they now have a
free tier and a Plus tier. Servers already over a free limit keep what they have but
can't add more.

### Dashboard audit log

**Setup > Audit log** lists every change made on the dashboard: who, when, and the
before and after value of each setting. It covers settings pages, role menus,
verification panels, tags, embeds, case edits, levels, the bot profile and rank card
backgrounds. Entries are kept for 180 days. To also post them in Discord, pick a
channel for **Logging > Dashboard changes**.

### Reminders

`/remind set time:30m reminder:Take the pizza out` (or `=remind 30m Take the pizza out`).
When it's time, Phoenix replies to the command's message in the same chat and pings
you. Add `dm:true` (`--dm` with the prefix) to get it in your DMs instead. If Phoenix
can't post in the chat (it was deleted, Phoenix lost access, or the command was used
as a user app somewhere Phoenix isn't), the reminder goes to your DMs.
`/remind list` and `/remind cancel` manage them. Reminders can be 1 minute to 1 year
away, and each person can have 25.

Reminders are stored in MongoDB and scheduled with BullMQ. Each one is claimed
atomically when sent, so it's never delivered twice, and on startup Phoenix sends any
that came due while it was offline and reschedules the rest.

### Deploying part four

`npm install` isn't needed (no new packages). Run `npm test` and `npm run build:web`,
then restart. New collections (`reminders`, `dashboardaudits`) are created
automatically.

## Part five: message embeds and the emoji picker

### Embeds on more messages

The welcome message, welcome DM, goodbye message, level up message, verification
panel and honeypot warning can each have a saved embed (made on the Embeds page), sent with the text or
instead of it. Placeholders work in the embed too, and `{{level}}` works in the level
up embed. The preview under each message shows the text and embed together, like
Discord does. Old settings with only text keep working as before.

- **Welcome DM:** keeps the "Sent from" button.
- **Goodbye:** mentions never ping, since the person has left.
- **Verification panel:** without an embed, the text goes in the orange box as before.
  With one, the text goes above the embed. Server placeholders like `{{servername}}`
  are filled in; member ones are left empty, since the panel isn't for one member.
  The panel's button can also have an emoji now (✅ by default).
- **Honeypot warning:** works the same way: the red box as before, or the warning
  text above a saved embed. Server placeholders are filled in here too.
- Embeds used by any of these can't be deleted until they're swapped out, like
  embeds used by tags or autoresponses.

### Emoji picker

Text boxes that can hold emojis have an emoji button in the corner: message texts
on every settings page, tags, the embed builder, role menu and embed messages, the
verification button text, Phoenix's nickname and bio, and the UserDB "About you"
box. It opens a picker with every standard emoji (search, categories, recently
used, skin tones) and a section for the server's own emojis. Emojis Phoenix can't
use (locked to roles it doesn't have, or unavailable on the server's boost level)
are hidden, and the section header says how many. Places where custom emojis don't
show in Discord (nicknames, bios, embed author names and footers, button text) only
offer standard ones.

Settings that are a single emoji (the starboard reaction, role menu options and the
verification button emoji) open the picker when clicked instead of being typed.

The emoji list loads only when a picker is first opened (about 70 KB). It comes from
unicode-emoji-json (MIT, license file next to it in `frontend/src/components/emoji`),
up to Emoji 15.1.

### Deploying part five

`npm install` isn't needed. Run `npm test` and `npm run build:web`, then restart.

## Part six: cards, counting, notifications and more moderation

### Welcome and goodbye cards

The Welcome & goodbye page has a **Welcome card** and a **Goodbye card**: an image with
the member's avatar and three lines of text (title, subtitle, bottom line), sent with
the message. Placeholders work in the text. Servers can upload their own background
(PNG or JPEG, up to 8 MB, cropped to 1100 × 500) like rank cards, and set how much
it's darkened. The page shows a live preview with you as the member. With a saved
embed that has no image, the card goes inside the embed.

Cards use the Geist font (SIL Open Font License, `static/fonts`), so they look the
same on every machine. Uploaded backgrounds go in `static/greetingcards` (ignored by
git, like rank cards).

### Moderation

- **Make the roles for me:** buttons on the Moderation page create the mute role or
  the shadowban role (with its #shadowbanned channel and pinned notice) and set its
  permissions in every channel, like the old `muterole --create` and `shadowbanrole
  --create`. It runs in the background with a progress bar, and saves the new role.
- **Temporary warnings:** `/mod warn` takes an optional length (`=warn user 7d
  reason`), and servers can set how long warnings last by default. Expired warnings
  stop counting toward the punishment system; the Cases page and `/mod infractions`
  show when each one runs out. Automod warnings use the default too.
- **Reasons:** servers can list their own reasons. They're suggested as moderators
  type in the reason box of every `/mod` command. With **Only allow these reasons**
  on, a moderation command with any other reason (or none) is refused, for slash and
  prefix commands alike.
- **Reply after an action:** servers can replace "✅ Banned so-and-so" with their own
  text and/or a saved embed. Member placeholders are about the member, plus
  `{{action}}`, `{{reason}}`, `{{duration}}`, `{{case}}`, `{{moderator}}`,
  `{{warnings}}` and `{{emoji}}`. Notes like "User was not notified." are added
  underneath. The reply never pings anyone.

### Counting

**Community > Counting**: pick a channel and members count up one number at a time.
Anything that isn't the next number is deleted (and by default nobody can count twice
in a row). Options: react to correct numbers (with any emoji), start over after a
wrong number, and give a role for a while to people who make too many mistakes in a
day. The page shows the count, the next number and the best score, and lets you set
the count. Counting is safe against two people posting the same number at once.

### Autopublish

**Messages > Autopublish**: pick announcement channels and Phoenix publishes every new
message in them (optionally only people's, not bots'). Discord allows 10 published
messages per channel per hour.

### Notifications

**Messages > Notifications**: post in a channel when someone goes live or posts.

| Platform | What's announced | Needs |
|---|---|---|
| YouTube | New videos; live streams too with a Google API key | `googlekey` (already used by `/youtube`) for live streams |
| Twitch | Going live | `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` |
| Bluesky | New posts (not replies or reposts) | nothing |
| X | New posts (not replies or reposts) | `X_BEARER_TOKEN` (X's paid API) |
| Reddit | New posts in a subreddit or by a user | nothing |
| RSS feed | New items in any RSS or Atom feed (blogs, Mastodon...) | nothing |

People can paste a link or a handle; Phoenix tidies it up when saving. Each account
can ping a role, has its own message and embed, and can announce everything, only
live streams or only posts. Placeholders: `{{creator}}`, `{{title}}`, `{{link}}`,
`{{platform}}`, `{{game}}` and `{{thumbnail}}`, plus the server ones.

Each account is checked once no matter how many servers follow it (YouTube, Bluesky
every 5 minutes, Twitch every 2, Reddit and RSS every 10, X every 15), on cluster 0.
The first check only learns what's already there, so adding an account doesn't post
its old videos. Accounts that keep failing are checked less often. The page shows
each account's status (found, last checked, or what went wrong). RSS feeds on the
bot's own machine or private network are refused. Servers can follow 5 accounts, or
25 with Phoenix Plus.

### Smaller things

- **AFK:** when someone comes back, Phoenix lists where they were mentioned while
  they were away, with links (mentions in other servers are only counted). Servers
  can turn the list off.
- **New placeholders:** `{{random: one | two | three}}` picks one at random each
  time (choices can hold other placeholders), and in tags and autoresponses `{{args}}`
  is what was typed after the tag's name (or after the trigger), with `{{args.1}}`,
  `{{args.2}}`... for single words. `/tag` has a new optional `args` box.
- **Tags:** a tag can delete the command that showed it. The `=tag name` message is
  deleted, and with `/tag` only the tag is posted.
- **Phoenix's emojis:** the General page can swap Phoenix's success, error, warning and
  info emojis for any emoji. Everything said while running that server's commands
  uses them.
- **Dashboard:** the settings search is now in the top bar, centered (on its own row
  on phones).

### Deploying part six

No new packages. Run `npm test` and `npm run build:web`, then restart. New
collections (`countingstates`, `notificationfeeds`) are created automatically. For
Twitch and X notifications, add the keys above to `.env` (see `example.env`).

## Part seven: dependencies brought up to date

Merged `main` first (the Redis URL / host and port settings from pull request #20,
and `scripts/import-levels.js`), then updated every package to its latest version,
except where noted.

| Package | Before | Now | Notes |
| --- | --- | --- | --- |
| discord.js | 14.24 | 14.29 | Ephemeral replies use `flags: MessageFlags.Ephemeral` (the `ephemeral` option is deprecated). |
| @sapphire/framework | 5.4 | 5.5.1 | Latest 5.x. See "Held back" below. |
| mongoose | 8.19 | 9.13 | `findOneAndUpdate` uses `returnDocument: "after"` instead of the deprecated `new: true`. |
| speedgoose | 2.1 | 2.6 | Needs Mongoose 9. |
| express | 4.21 | 5.3 | Catch-all route is `/{*path}`; the avatar/banner route no longer uses a regex path; a busy port is logged instead of crashing. |
| undici | 6.22 | removed | See "Fix: uploads" in part eight. |
| discord-hybrid-sharding | 2.2 | 3.0 | No code changes needed. |
| deepl-node | 1.22 | 2.2 | `Translator` is now `DeepLClient`. |
| @google-cloud/translate | 8.5 | 10.4 | Same v2 API. |
| @napi-rs/canvas | 0.1.82 | 1.2 | canvacord is pointed at the same copy (one canvas instead of two). |
| pretty-ms | Team Custard fork | 10.0 | The fork existed to make it loadable from CommonJS; Node can now `require()` ES modules. |
| eslint | 8.57 | 10.17 | `eslint.config.js` replaces `.eslintrc.json`, same rules; formatting rules come from `@stylistic/eslint-plugin`. |
| prettier, esbuild, react | | latest | Website rebuilt. |

Removed:

- `dotenv`: Node's built-in `process.loadEnvFile()` reads `.env` (`tools/env.js`). Same
  behavior: variables already set in the environment win, and a missing `.env` is fine.
- `moment-timezone`: `tools/timezones.js` uses `Intl`, which has the same time zone
  database. Same output for `/userdb timefor` and `/api/timefor`.
- `youtube-search`: unmaintained, and it pulled in an old axios with known security
  problems. `/youtube` calls the YouTube Data API directly with the same `googlekey`.
- `nodemon`: `npm run dev` uses `node --watch`.
- Unused: `bullmq` (the scheduled tasks plugin brings its own), `@sapphire/plugin-subcommands`,
  `discord-perms-array` and `languagedetect`.

Also: built-in modules are required as `node:fs` and so on, `engines` asks for Node
22.19 or newer, and the website has a `package-lock.json` now.

### Held back

- **Sapphire framework 6** (and `@sapphire/discord.js-utilities` 8, which goes with it)
  came out on December 5. It only ships as an ES module, so every file in the bot would
  have to move from `require` to `import`, and it needs Node 24. More importantly, the
  Sapphire plugins Phoenix uses (scheduled tasks and HMR) haven't been released for it
  yet. The code no longer uses anything Sapphire 6 removed, so the move is ready when
  the plugins are.

### Known advisories left

`npm audit` still lists two moderate ones that can't be fixed from here:

- `file-type` inside canvacord (a hang on a malformed ASF video file). Rank card
  backgrounds are checked to be PNGs on upload, so a video never reaches it.
- `cron-parser` inside the scheduled tasks plugin's own BullMQ (very long cron
  patterns). Phoenix doesn't schedule anything with cron patterns from users.

### Deploying part seven

1. Update Node.js to 24 (22.19 is the minimum).
2. Delete `node_modules` and run `npm install`: most packages changed, and the old
   pretty-ms came from GitHub.
3. `npm test`, then restart. The website build is committed, so `npm run build:web` is
   only needed if you change `frontend/src`.

## Part eight: security review

A pass over the dependencies and the bot's own code. Each fix has a test.

### Dashboard: nobody can hand out more than they have

The dashboard only needs Manage Server, which in Discord doesn't let someone give out
roles, ban people or post where they can't. Phoenix now follows the same rules for
everyone except the server owner and administrators (`web/privilege.js`):

- **Roles:** a role set up to be handed out (role menus, verified and unverified
  roles, level rewards, mute and shadowban roles, the counting role, the role command
  whitelist) must be below your highest role and have no permission you don't have.
  Before, someone with Manage Server could put an admin role in a role menu and pick
  it.
- **Permission overrides:** you can only let other roles use commands you can use
  yourself (someone without Ban Members can't give a role `/mod ban`).
- **Channels:** posting a role menu, the verification panel, the honeypot warning or
  an embed, and picking the channel for welcome, goodbye, level up, starboard,
  notification, timed and sticky messages, only works in channels where you can send
  messages.
- Settings someone else already set up stay as they are when you save the page.

### Bot

- **Pings:** by default Phoenix's messages only ping users. @everyone, @here and role
  pings happen only where a feature allows them on purpose (notifications pinging a
  role). Members could get `@everyone` into replies through tag arguments, names and
  custom commands.
- **Command permissions** count channel overrides: someone denied Manage Messages in
  one channel can't purge it through Phoenix. `echo`, `lockdown channel`, `slowmode`
  and `updates` check the member's permissions in the channel they name, and `echo`
  only pings @everyone for someone allowed to.
- **Role menus** only give roles that are in the menu now (an old posted menu could
  still hand out a role taken out of it), and add or remove just those roles instead of
  rewriting all of the member's roles.
- **Verification:** the code stays on the bot (15 minutes, works once). It used to
  travel in the form's id, where a self-bot could read it or send a form with its own.
- **Custom commands** (the old `$[[exec|...]]` ones still in some servers' data) run
  other commands with those commands' own checks, and never developer commands. Before,
  `exec` skipped every check, including the one that keeps `eval` developer-only.
- **`/addemoji`** downloads the image itself, refusing links to the bot's own machine or
  network (`tools/publicFetch.js`, shared with RSS feeds) and files over 256 KB. Welcome
  cards only load avatars from Discord's CDN.
- **Secrets** (the token, keys and database URLs from `.env`) are removed from error
  messages, the error webhook and `eval` output (`tools/redact.js`).

### Website

- `/api/utilities/activate` accepted requests with no key when `UTILSPUBKEY` wasn't
  set, which switched utilities on for any server. It now needs the key, compared in
  constant time.
- Security headers: a Content Security Policy (only the site's own scripts), HSTS,
  Permissions-Policy and Cross-Origin-Opener-Policy. Checked in Chrome on every page.
- The HTTPS redirect uses the configured site address instead of the request's Host
  header. A malformed cookie no longer causes an error. Another site can't log people
  out by linking to `/dash/logout`. Checking a server you can't manage asks Discord
  at most every 10 seconds.

### Dependencies

`npm audit` for the website: 0. For the bot, the `file-type` advisory is fixed:
canvacord's old `file-type` is swapped for a small adapter (`vendor/canvacord-file-type`)
that uses the current, fixed version. What's left is `cron-parser` inside the
scheduled tasks plugin's own BullMQ (3 entries for the one issue). It only affects cron
patterns, and Phoenix's tasks use plain delays, so it can't be reached. It goes away
when the plugin updates BullMQ.

The git history (all branches) has no tokens, keys or passwords in it.

### Fix: uploads

Updating undici to 8 (part seven) broke every discord.js request with a file, such as
log webhooks with attachments ("body must be a FormData created by this undici
package instance"). Loading undici 8 replaces the HTTP dispatcher that discord.js's
own undici 6 uses, and undici 8 refuses undici 6's uploads. Phoenix no longer depends
on undici itself: `tools/publicFetch.js` uses Node's `http`/`https` (with the same
address checks) and the old `/api/login` route uses Node's `fetch`. A test checks that
uploads still work with every module loaded.

### Deploying part eight

`npm install` (the canvacord adapter), `npm test`, restart. Members who had the
verification form open when you restart press the button again.

## Things to check after deploying

- **Logging:** log a message edit and delete, a ban and a role change, and check
  they appear.
- **Moderation:** run `/mod warn` with a punishment system step configured, a
  temporary `/mod ban`, then `/mod unban`.
- **Dashboard:** log in, change a setting, and check that the bot uses it within a
  minute (Redis cache TTL).
- **Role menus:** post a role menu from the dashboard and pick a role.
- **Leveling:** chat with leveling on, then check `/leveling rank`, `/leveling leaderboard`
  and the leaderboard page it links to. Upload a rank card background.
- **Automod:** turn on the invite filter, post an invite from an account without
  Manage Messages, and check the message is deleted, the warning is logged and the
  case appears. Link a Discord AutoMod rule and trigger it.
- **Bot profile:** change Phoenix's nickname and avatar, then trigger a server log and
  check the webhook uses them.
- **Embeds:** save an embed on the dashboard and load it with `/embed`, then send one.
- **Website:** open the home page, commands and a leaderboard on a phone and a computer.
- **Placeholders:** add a tag with `{{mention}}`, `{{servericon}}` in an attached
  embed's thumbnail and `{{date}}`, and show it.
- **Autoresponses, timed and sticky messages:** add one of each in a test channel and
  check the 15 second autoresponse cooldown and that the sticky stays at the bottom.
- **Honeypot:** with a test account, post in the honeypot channel.
- **User app:** with Phoenix installed on your account, run `/translate` and
  `/userdb timefor` in a DM with a friend.
- **UserDB:** open `/userdb` on the website, detect your time zone, save, and check
  `/userdb display`. Then try "Delete my UserDB data" on a test account.
- **AFK:** set an AFK status, have someone mention you, then talk again.
- **Audit log:** change a setting and check it appears in the audit log (and the
  Dashboard changes channel, if set).
- **Reminders:** `/remind set time:1m reminder:test`, once in a channel and once with
  `dm:true`.
- **Message embeds:** pick a welcome embed, join with a test account, and check the
  channel message and the DM. Post the verification panel with an embed.
- **Emoji picker:** add a server emoji to a welcome message with the emoji button and
  check it shows in Discord; pick a starboard reaction from the picker.
- **Cards:** turn on the welcome card, upload a background, and join with a test
  account.
- **Mute and shadowban roles:** on a test server, use "Make the mute role" and check a
  few channels' permissions.
- **Warnings and reasons:** add two reasons, turn on "Only allow these reasons", and
  try `/mod warn` with one of them, with your own reason, and with `7d`.
- **Counting:** count to 3 with two accounts, then post a wrong number.
- **Notifications:** follow a YouTube channel and a Bluesky account, and check the
  status panel says they were found.
- **Status emojis:** pick a success emoji on the General page and run a command.
- **Startup:** look for the "[commands]" line saying which unused commands were removed.
- **After part seven:** `/youtube video` and `/userdb timefor`, translate a message
  with DeepL, and change a setting on the dashboard.
- **After part eight:** with a moderator account that has Manage Server but isn't an
  admin, try putting a role above theirs in a role menu (it should be refused), and
  verify with a test account.
