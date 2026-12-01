fx_version 'cerulean'
games { 'gta5', 'rdr3' }
rdr3_warning 'I acknowledge that this is a prerelease build of RedM, and I am aware my resources *will* become incompatible once RedM ships.'

name 'FluteFiveMConnect'
description 'Connects the server to a Flute CMS site (GameLink v1)'
version '1.0.0'
license 'GPL-3.0-or-later'

node_version '22'
server_script 'server/main.js'
client_script 'client/main.lua'

ui_page 'html/index.html'
nui_callback_strict_mode 'true'

files {
  'html/index.html',
  'html/menu.css',
  'html/menu.js',
  'html/tree.js',
  'html/vendor/qrcode.js',
}
