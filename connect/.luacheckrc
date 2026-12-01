std = 'lua53'
exclude_files = { '.tmp/**' }
max_line_length = 160
files['fxmanifest.lua'] = { allow_defined_top = true, ignore = { '113', '111' } }
read_globals = {
  'RegisterNetEvent', 'RegisterNuiCallback', 'SendNUIMessage', 'SetNuiFocus', 'TriggerServerEvent',
  'AddEventHandler', 'GetCurrentResourceName', 'RegisterKeyMapping', 'GetConvar',
}
