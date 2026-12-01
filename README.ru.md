<a href="https://flute-cms.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/banner-dark.png">
    <img alt="flute-fivem, плагин для Flute CMS" src=".github/banner-light.png">
  </picture>
</a>

<p align="center">
  Связывает сервер FiveM или RedM с сайтом на Flute CMS. Серверный JavaScript на Node из комплекта FXServer, без npm-пакетов и открытых портов.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: GPL-3.0" src="https://img.shields.io/badge/license-GPL--3.0-blue"></a>
  <a href="https://fivem.net"><img alt="FiveM" src="https://img.shields.io/badge/FiveM-FXServer-555"></a>
  <a href="https://redm.net"><img alt="RedM" src="https://img.shields.io/badge/RedM-FXServer-555"></a>
</p>

<p align="center"><a href="README.md">English</a> · <b>Русский</b></p>

<p align="center">
  <img src=".github/demo.gif" width="420" alt="Меню сайта в NUI-скине, как его показывает предпросмотр в админке">
</p>

> На живом FXServer ресурс ещё не запускался. Прочитайте [Прежде чем что-то продавать](docs/connect/README.ru.md#прежде-чем-что-то-продавать): лицензия Cfx ограничивает, что может продавать сервер FiveM или RedM.

## Что умеет

- <img src=".github/icons/server-square.svg" width="18" height="18" align="top"> Передаёт сайту игроков онлайн с их лицензией Rockstar, название и версию сервера и игру (FiveM или RedM).
- <img src=".github/icons/programming.svg" width="18" height="18" align="top"> Выполняет команды сайта: консольные команды, кик, сообщения, группы ACE, баны, блокировки чата и голоса, деньги, предметы, машины, работы (Qbox, QBCore, ESX, ND Core, VORP, RSG). На каждую уходит ответ, дважды она не выполняется.
- <img src=".github/icons/bell.svg" width="18" height="18" align="top"> Сообщает о входах, выходах, банах txAdmin, жалобах EasyAdmin `/report`, смертях и шлёт `player.stats`.
- <img src=".github/icons/link-round.svg" width="18" height="18" align="top"> `/link КОД` привязывает лицензию Rockstar к сайту, `/login` даёт одноразовую ссылку для входа с QR-кодом.
- <img src=".github/icons/widget.svg" width="18" height="18" align="top"> `/flute` открывает меню сайта в окне NUI.
- <img src=".github/icons/shield-check.svg" width="18" height="18" align="top"> Принимает только ответы с подписью сайта.

## Что нужно на сайте

| Функция плагина | Модуль сайта | Цена |
|---|---|---|
| Привязка аккаунта, ссылка для входа, баланс, меню сайта, игроки онлайн | Ядро Flute | бесплатный |
| Баны, муты и гэги | [Sentinel](https://flute-cms.com) | платный |
| Статистика игроков | [Stats](https://flute-cms.com) | бесплатный |
| Жалобы на игроков | [Reports](https://flute-cms.com) | платный |
| Выдача групп и привилегий | [GiveCore](https://flute-cms.com) | бесплатный |

## Установка

1. Скачайте `flute-fivem-fxserver-1.0.0.zip` из [Releases](https://github.com/Flute-CMS/flute-fivem/releases) и распакуйте в `resources/`. Получится `resources/FluteFiveMConnect/`.
2. Добавьте в `server.cfg`:

   ```
   ensure FluteFiveMConnect
   add_ace resource.FluteFiveMConnect command allow
   ```

3. На сайте: Админка → Серверы → ваш сервер → **GameLink** → скопируйте токен.
4. В консоли сервера:

   ```
   flute_setup https://ваш-сайт.example flute_srv_xxxxxxxx
   ```

   Ответ `Connected to … (server #N)` значит, что всё работает, `flute_status` показывает состояние в любой момент.

## Настройки

Переменные (convar) в `server.cfg` (`set имя значение`; для токена никогда не `sets` и не `setr`). Что меняют в первую очередь:

| Convar | По умолчанию | Смысл |
|---|---|---|
| `flute_url`, `flute_token` | из `flute_setup` | адрес сайта и токен; значения здесь важнее `flute_setup` |
| `flute_allow_raw` | `false` | выполнять консольные команды сайта; без них остаются только типовые действия |
| `flute_allow_insecure_http` | `false` | разрешить адрес сайта с `http://` (только для сайта на этой же машине) |
| `flute_allow_privileged_groups` | `false` | разрешить сайту выдавать группы из `flute_protected_groups` (`admin,superadmin,god,owner,root`) |
| `flute_report_deaths` | `true` | слать `player.death` и `player.stats` |
| `flute_locale` | `en` | язык сообщений и меню сайта: `en`, `ru`, `uk` |
| `flute_cmd_link`, `flute_cmd_login`, `flute_cmd_menu`, `flute_cmd_settings` | `link`, `login`, `flute`, `settings` | переименуйте команду, если она занята другим ресурсом |

Токен не покидает сервер: в каждом запросе id ключа и подпись, а из неподписанного ответа плагин ничего не выполняет. `flute_setup` работает только в консоли сервера.

Все переменные, чёрный список `raw`, идентичность, безопасность и чего пока нет: [docs/connect](docs/connect/README.ru.md).

## Ссылки

[Flute CMS](https://flute-cms.com) · [Все плагины](https://github.com/Flute-CMS) · [Полная документация](docs/connect/README.ru.md) · Лицензия: [GPL-3.0](LICENSE)
