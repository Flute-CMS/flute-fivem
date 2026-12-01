-- Thin client: hands server messages to the page and the page's clicks back to the server.
local focused = false

local function focus(on)
    if focused == on then return end
    focused = on
    SetNuiFocus(on, on)
end

RegisterNetEvent('flute:nui', function(message)
    if type(message) ~= 'table' then return end
    if message.type == 'open' or message.type == 'url' or (message.type == 'result' and (message.open_url or message.confirm)) then
        focus(true)
    elseif message.type == 'close' then
        focus(false)
    end
    SendNUIMessage(message)
end)

RegisterNuiCallback('select', function(data, cb)
    if type(data) == 'table' and type(data.id) == 'string' then
        TriggerServerEvent('flute:menu:select', data.id, type(data.payload) == 'table' and data.payload or {})
    end
    cb('ok')
end)

RegisterNuiCallback('close', function(_, cb)
    focus(false)
    TriggerServerEvent('flute:menu:closed')
    cb('ok')
end)

AddEventHandler('onResourceStop', function(name)
    if name == GetCurrentResourceName() then focus(false) end
end)

if RegisterKeyMapping then
    RegisterKeyMapping(GetConvar('flute_cmd_menu', 'flute'), 'Flute: open the site menu', 'keyboard', '')
end
