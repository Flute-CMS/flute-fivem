<a href="https://flute-cms.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/banner-dark.png">
    <img alt="flute-fivem, plugin for Flute CMS" src=".github/banner-light.png">
  </picture>
</a>

<p align="center">
  Connects a FiveM or RedM server to a Flute CMS site. Server-side JavaScript on the Node runtime of FXServer, no npm packages, no open ports.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue"></a>
  <a href="https://fivem.net"><img alt="FiveM" src="https://img.shields.io/badge/FiveM-FXServer-555"></a>
  <a href="https://redm.net"><img alt="RedM" src="https://img.shields.io/badge/RedM-FXServer-555"></a>
</p>

<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a></p>

<p align="center">
  <img src=".github/demo.gif" width="420" alt="The site menu in its NUI skin, as the admin panel previews it">
</p>

> Not run on a live FXServer yet. Read [Before you sell anything](docs/connect/README.md#before-you-sell-anything): Cfx's license limits what a FiveM or RedM server may sell.

## Features

- <img src=".github/icons/server-square.svg" width="18" height="18" align="top"> Sends the site the online players with their Rockstar license, the server name and version, and the game (FiveM or RedM).
- <img src=".github/icons/programming.svg" width="18" height="18" align="top"> Runs site commands: console commands, kicks, messages, ACE groups, bans, chat and voice blocks, money, items, vehicles, jobs (Qbox, QBCore, ESX, ND Core, VORP, RSG). Each one is answered and never runs twice.
- <img src=".github/icons/bell.svg" width="18" height="18" align="top"> Reports joins, quits, txAdmin bans, EasyAdmin `/report`, deaths and `player.stats`.
- <img src=".github/icons/link-round.svg" width="18" height="18" align="top"> `/link CODE` links the Rockstar license to the site, `/login` gives a one-time sign-in link with a QR code.
- <img src=".github/icons/widget.svg" width="18" height="18" align="top"> `/flute` opens the site menu in an NUI window.
- <img src=".github/icons/shield-check.svg" width="18" height="18" align="top"> Accepts only answers signed by the site.

## What the site needs

| Plugin feature | Site module | Price |
|---|---|---|
| Account linking, sign-in link, site balance, site menu, online players | Flute core | free |
| Bans, mutes and gags | [Sentinel](https://flute-cms.com) | paid |
| Player statistics | [Stats](https://flute-cms.com) | free |
| Player reports | [Reports](https://flute-cms.com) | paid |
| Granting groups and privileges | [GiveCore](https://flute-cms.com) | free |

## Install

1. Download `flute-fivem-fxserver-1.0.0.zip` from [Releases](https://github.com/Flute-CMS/flute-fivem/releases) and unpack it into `resources/`. You get `resources/FluteFiveMConnect/`.
2. Add to `server.cfg`:

   ```
   ensure FluteFiveMConnect
   add_ace resource.FluteFiveMConnect command allow
   ```

3. On the site: Admin → Servers → your server → **GameLink** → copy the token.
4. In the server console:

   ```
   flute_setup https://your-site.example flute_srv_xxxxxxxx
   ```

   `Connected to … (server #N)` means it works, `flute_status` shows the state at any time.

## Settings

Convars in `server.cfg` (`set name value`; never `sets` or `setr` for the token). The ones you change first:

| Convar | Default | Meaning |
|---|---|---|
| `flute_url`, `flute_token` | from `flute_setup` | site address and token; values here win over `flute_setup` |
| `flute_allow_raw` | `false` | run console commands from the site; off leaves only typed actions |
| `flute_allow_insecure_http` | `false` | allow an `http://` site address (only for a site on this machine) |
| `flute_allow_privileged_groups` | `false` | let the site grant the groups in `flute_protected_groups` (`admin,superadmin,god,owner,root`) |
| `flute_report_deaths` | `true` | send `player.death` and `player.stats` |
| `flute_locale` | `en` | language of messages and the site menu: `en`, `ru`, `uk` |
| `flute_cmd_link`, `flute_cmd_login`, `flute_cmd_menu`, `flute_cmd_settings` | `link`, `login`, `flute`, `settings` | rename a command another resource already uses |

The token never leaves the server: every request carries the key id and a signature, and the plugin runs nothing from an unsigned answer. `flute_setup` works only in the server console.

Every convar, the `raw` blacklist, identity, security and what is not supported yet: [docs/connect](docs/connect/README.md).

## Links

[Flute CMS](https://flute-cms.com) · [All plugins](https://github.com/Flute-CMS) · [Full documentation](docs/connect/README.md) · License: [GPL-3.0](LICENSE)
