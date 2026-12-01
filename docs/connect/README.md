# FluteFiveMConnect

[Русский](README.ru.md)

Resource for FiveM and RedM servers that connects the server to a [Flute CMS](https://flute-cms.com) site over the GameLink v1 protocol. Server-side JavaScript on the Node runtime that ships with FXServer, no npm packages, no open ports: the server calls the site, the site never calls the server.

Version 1.0.0. It has not been run on a live FXServer yet.

## What it does

- Reports the server to the site: online players with their Rockstar license, server name and version, game (FiveM or RedM).
- Runs what the site sends: console commands, kicks, chat messages, notifications and on-screen titles, ACE groups, bans, chat and voice blocks, money, items, vehicles, jobs. Every command gets an answer and never runs twice, even after a restart.
- Tells the site about joins and quits, about bans issued or revoked in txAdmin, and about players reported with EasyAdmin's `/report`.
- Reports deaths (`player.death`): the weapon, the killer, a headshot and the `roadkill` tag for a player run over or rammed by a car (credited to its driver). Sends `player.stats` with `damage` dealt to other players and `suicides`: only what changed since the last time, once a minute while the site answers and when the player leaves, with an id a resent batch does not count twice. While the site is down the figures add up in memory and go out later as one event. Needs OneSync and FXServer 37655 or newer (`onPedDeath`); without them nothing is sent. See "Deaths and what to trust" below.
- `/link CODE` attaches the player's Rockstar license to a site account, `/login` gives a one-time sign-in link with a QR code.
- `/flute` opens the site's menu in an NUI window (`/settings` opens its settings page): a panel on the right with pages, images, descriptions, buttons with prices, switches, confirmation, links with QR codes. Arrows move, Enter picks, Backspace goes back, Esc closes, ←/→ turn pages of 10; the mouse works too. The menu itself is built on the site.
- Checks that every answer came from the site (signed answers), because the network between the server and the site may not be trusted.

| Site action | On the server |
|---|---|
| `raw` | console command through `ExecuteCommand` (can be switched off; a blacklist applies). `{source}` becomes the player's server id |
| `player.kick` | `DropPlayer` with the reason |
| `message.player`, `message.broadcast` | chat line through `chat:addMessage` |
| `notify.player` | toast in the NUI page plus a chat line |
| `message.title` | large title across the screen |
| `group.add`, `group.remove` | ACE principal `group.<name>` for the player's license; kept by the resource, replayed after a restart and removed at `expires_at` |
| `ban.apply`, `ban.lift` | the resource's own ban list, checked when a player connects; matches either of the player's licenses |
| `comms.gag` | the resource's own list; the player's chat lines are dropped through the `chat` resource's `chatMessage` event, and the player is told why (at most once in 5 s) |
| `comms.mute` | the resource's own list; `MumbleSetPlayerMuted` on the built-in voice, set again every 5 s while the block lasts, so a reconnect to voice or a modified client lifts it for 5 s at most |
| `comms.unblock` | `type` `gag`, `mute` or `all`; removes the block and unmutes the player. Always accepted, so a lift is not lost while `chat` restarts |
| `economy.deposit`, `economy.withdraw` | accounts of the running framework, `currency` is the account name, the cash account by default. Qbox, QBCore: `cash`, `bank`, ...; ESX: `money`, `bank`, `black_money`; ND Core: `cash`, `bank`; VORP: `money`, `gold`, `rol`; RSG: `cash`, `bank`, `gold`, `bloodmoney` |
| `fivem.item.give` | ox_inventory, qb-inventory, vorp_inventory, rsg-inventory or the ESX inventory; checks room first, then gives the whole amount |
| `fivem.vehicle.give` | Qbox with qbx_vehicles: `CreatePlayerVehicle` |
| `fivem.job.set` | job and grade in Qbox, ESX, QBCore, ND Core (a group marked as a job, `grade` is one of its rank weights), VORP (any name, as VORP's own `addJob` takes it; the job label becomes the job name) or RSG |
| `menu.refresh` | drops the cached menu of one player or of everyone |

The resource reports only the actions it can run right now: money, items, vehicles and jobs appear only when the matching framework is started, `raw` and groups only when the resource has the ACE permission to run console commands, `comms.gag` only while the `chat` resource is started, and `comms.mute` only when the server has the Mumble natives and voice is not on an external Mumble server (`voice_externalAddress`).

All blocks are kept in the resource's KVP by the player's Rockstar license (both licenses match), run out by themselves, and come back after a restart and when the player joins again. They come from the site, so nothing is sent back as `comms.issued`. `record: "site"` changes nothing: this list is what enforces the block, and no other database is written.

RSG keeps cash, blood money and (when switched on) gold as inventory items. A deposit into such an account first checks that the money items fit; if not, the player is told and the command waits, as an item would.

## What it does not do yet

- Money, items, vehicles and jobs go to the character the player is playing now, so they wait until the player is online with a loaded character. Offline delivery is ambiguous when one license has several characters.
- `admin.reload` and `vip.reload` are answered `unsupported_action` on purpose: groups are ACE principals the resource adds itself, so there is no cache to reload.
- A gag only covers chat that goes through the stock `chat` resource. Chat commands of other resources (`/me`, `/ooc`, phone messages) are not stopped, and the line still shows in the server console. Other `chatMessage` handlers still see the line: ESX, QBCore, Qbox and RSG only cancel `/` lines there, but a chat resource that re-sends lines from its own handler would get around the gag. A mute only works on the built-in Mumble voice (pma-voice, the stock voice); TeamSpeak-based voice (SaltyChat, TokoVOIP) is not covered. When a mute runs out the player is unmuted, even if another resource muted them in the meantime.
- vRP has no bridge: upstream has not been updated since 2025 and the live forks are closed. Use `raw` with its console commands.
- EasyAdmin bans are not read or written: EasyAdmin raises no public event when it bans. Only its reports are passed on.
- Bans issued in txAdmin while the resource or the server is down are not reported, and site bans do not appear in txAdmin's own list.

## Before you sell anything

Cfx's Platform License Agreement forbids selling in-game currency for real money (section 3.1(3)), loot boxes and other chance-based items (3.1(2)) and Rockstar's own virtual items (3.1(4)). Cfx names Tebex as the only payment provider allowed for FiveM and RedM servers, and taking payments through anything else breaks the agreement. This resource only delivers what the site sends; it cannot tell a reward from a purchase. Before you put a FiveM or RedM server on sale in Flute, read the [PLA](https://static.cfx.re/platform-license-agreement-10-sept-2026.pdf) and the [Tebex guide in the Cfx docs](https://docs.fivem.net/docs/server-manual/setting-up-a-tebex-store/). The PLA also requires every page that sells something for the server to name its operator with a working e-mail and to say the server is not approved, sponsored or endorsed by Rockstar Games.

## Install

1. Download `flute-fivem-fxserver-<version>.zip` from [Releases](https://github.com/Flute-CMS/flute-fivem/releases) and unpack it into `resources/`. The folder must stay `FluteFiveMConnect` (or change the name in the `add_ace` line below).
2. Add to `server.cfg`:

   ```
   ensure FluteFiveMConnect
   add_ace resource.FluteFiveMConnect command allow
   ```

   The ACE line lets the resource run console commands (`raw`) and grant groups. Without it both are switched off and the console says so.
3. On the site: Admin → Servers → your server → **GameLink** → copy the token.
4. In the server console:

   ```
   flute_setup https://your-site.example flute_srv_xxxxxxxx
   ```

   `Connected to … (server #N)` means it works. `flute_status` shows the state at any time, `flute_sync` syncs now.

`flute_setup` keeps the address and token in the resource's KVP storage. The server console and txAdmin's live console show the line you typed, so if those logs are shared, put the token into `server.cfg` instead: `set flute_url "https://your-site.example"` and `set flute_token "flute_srv_…"`. Use `set`, never `sets` or `setr`: those publish the value to the server list and to players. Values in `server.cfg` win over `flute_setup`. When `flute_token` is set there, the token goes only to `flute_url` from `server.cfg` (a URL saved by `flute_setup` is ignored) and `flute_setup` refuses to run.

`flute_setup`, `flute_sync` and `flute_status` run only in the server console or over RCON, never from the game, admins included: whoever changes the URL receives the token's requests.

GameLink setup on the server page in the Flute admin (Servers → server → Plugins):

![GameLink setup in the Flute admin](../images/connect-en.webp)

Players link their game account in their profile: Settings → Linked accounts → Get code.

![Linking a game account in the profile](../images/profile-link-en.gif)

## Settings

All settings are convars in `server.cfg` (`set name value`).

| Convar | Default | Meaning |
|---|---|---|
| `flute_url` | (from `flute_setup`) | site address |
| `flute_token` | (from `flute_setup`) | the server's token |
| `flute_allow_insecure_http` | `false` | allow an `http://` site URL. Only for a site on the same machine or a local test |
| `flute_allow_raw` | `false` | `true` lets the site run console commands (`raw`) |
| `flute_protected_groups` | `admin,superadmin,god,owner,root` | groups `group.add` never grants (case does not matter). A group that is allowed the ACE `command` or one of the dangerous `command.*` (directly or through a parent principal) is refused too; the ack is `failed: invalid_args` and the console names the reason |
| `flute_allow_privileged_groups` | `false` | `true` lets the site grant those groups |
| `flute_raw_blacklist` | see below | comma-separated list that replaces the default rules; the core rules below always apply |
| `flute_report_deaths` | `true` | send `player.death` and `player.stats`. Read once at start: subscribing makes FXServer raise its ped events for every ped, so `false` leaves them off |
| `flute_locale` | `en` | language of the resource's own messages and of the site menu: `en`, `ru`, `uk` |
| `flute_cmd_link`, `flute_cmd_login`, `flute_cmd_menu`, `flute_cmd_settings` | `link`, `login`, `flute`, `settings` | rename a command another resource already uses. The key binding (Settings → Key Bindings → FiveM) follows `flute_cmd_menu` only when it is set with `setr` |

### The `raw` blacklist

Every statement of a site command (split at `;` and line breaks) is checked, and the whole command is refused (`failed: invalid_args`) when a statement's command name matches a rule. A rule ending in `*` covers every command starting with it. Core rules, always checked and not replaced by `flute_raw_blacklist`: `alias`, `unalias`, `exec`, `vstr`, `+vstr`, `-vstr`, `bind`, `rcon`, `rcon_*`, `quit`, `run`, `crun`, `runcode`, `start`, `stop`, `ensure`, `restart`, `refresh`, `add_ace`, `add_principal`, `remove_*`, `add_unsafe_*`, `add_filesystem_permission`, `add_convar_permission`, `set`, `sets`, `setr`, `seta`, `flute_*`. Default rules (replaced by `flute_raw_blacklist`): `quit`, `exec`, `alias`, `unalias`, `vstr`, `+vstr`, `-vstr`, `wait`, `toggle`, `cmdlist`, `con_*`, `start`, `stop`, `ensure`, `restart`, `refresh`, `add_ace`, `add_principal`, `remove_*`, `add_unsafe_*`, `add_filesystem_permission`, `add_convar_permission`, `set`, `sets`, `setr`, `seta`, `rcon_*`, `sv_*`, `steam_webapikey`, `mysql_*`, `onesync*`, `endpoint_*`, `txa*`, `flute_*`, `run`, `crun`, `runcode` (the stock `runcode` resource runs Lua with them), `profiler`, `neteventlog` (they write files).

Every convar is a console command too (`name value` sets it), so the list cannot name everything a line could change: keep `raw` off unless the site really needs it, and extend the list for the convars and commands of your own resources.

So that the check reads a command the way the FXServer console does, a command is also refused when it contains anything outside printable ASCII (tabs, control characters, Cyrillic text, non-breaking spaces), a `/*` comment, or a statement whose command name is followed by anything other than a space (quotes, JSON). Site commands that need non-ASCII text should use the typed actions (`message.player` and others), which do not go through the console.

## Identity

Players are reported to the site as `rockstar`: the `license2` identifier when the game has one, otherwise `license`, without the prefix, 40 lower-case hex characters. The same choice Qbox makes. Both licenses, the SteamID64, the Cfx.re account number and the Discord id (when present) go along in `players[].extra.flutefivem`, so the site can merge one person's accounts. A server with `sv_lan true` reports `auth_mode: offline`, because without the Cfx ticket check any client can claim any license.

## Security

The token never goes over the wire. Each request names the server by its key id (the first 32 hex characters of sha256 of sha256 of the token, one-way) and is signed with a key derived from the token; there is no bearer and no setting that sends one. The server clock must be within 60 s of the site. Every request also carries a fresh random value, the site signs its answer with the same key, and the resource runs nothing from an answer whose signature is missing or wrong: it treats it as a network failure, keeps its queue and tries again later. A refused key (`401`) or a rate limit (`429`) drops neither the queue nor the settings; the console asks to reset the token or update the site.

Node in FXServer is started with the stock options, and the resource asks it to check the site's certificate explicitly, so `NODE_TLS_REJECT_UNAUTHORIZED=0` set by another resource does not switch the check off. That the check works on a real server is not confirmed yet; the signatures protect either way. `http://` is refused unless `flute_allow_insecure_http` is on. Keep `flute_allow_raw` off if you do not need it.

Menu clicks come from the client and are treated as untrusted: the player is taken from the event's source, item ids are checked against a strict pattern, clicks are rate limited, and the site rebuilds the menu for that player before it runs anything. HTML from the site is reduced to a few text tags with no attributes, and images load only over `https`.

## Deaths and what to trust

FXServer has no death source a modified client cannot touch. The death, its weapon and the damage come from the victim's own client (`onPedDeath`, `onPedHealthChanged`), the hit from the attacker's (`weaponDamageEvent`). A kill and damage are credited to a player only when both agree: the victim names the attacker and the attacker reported a hit on the victim in the last 10 seconds. One modified client can neither hand itself kills nor pin kills on someone; two players working together still can. A death with no such hit is sent without a killer. The headshot is the attacker's own word (the hit landed on the head, `hitComponent` 20) and is read only on FiveM; RedM numbers the hit components differently. Game build 3258 was reported to give 0 for every hit component, which turns every headshot off. Weapon names cover the stock GTA V weapons; an addon gun, a vehicle weapon and every RedM weapon go out as `""`. NPC deaths are not counted. Grenade, rocket, fire and molotov kills probably arrive without a killer (the game reports explosions in a separate event); not checked in the game yet. Figures not yet sent when the resource or the server stops are lost.

## Build from source

- `node --test tests/*.test.js` runs the tests on Node 22 or newer, `node tests/integration.js` runs the whole resource against a stub site (needs `python3`).
- `sh tools/package.sh` builds the release zip into `dist/`.

## License

GPL-3.0, see [LICENSE](https://github.com/Flute-CMS/flute-fivem/blob/main/LICENSE). `html/vendor/qrcode.js` is Kazuhiko Arase's QR Code Generator, MIT.
