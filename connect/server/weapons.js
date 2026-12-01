'use strict';

const NAMES = [
  'unarmed', 'knife', 'nightstick', 'hammer', 'bat', 'golfclub', 'crowbar', 'bottle', 'dagger', 'hatchet', 'knuckle', 'machete',
  'flashlight', 'switchblade', 'poolcue', 'wrench', 'battleaxe', 'stone_hatchet',
  'pistol', 'pistol_mk2', 'combatpistol', 'appistol', 'pistol50', 'snspistol', 'snspistol_mk2', 'heavypistol', 'vintagepistol',
  'flaregun', 'marksmanpistol', 'revolver', 'revolver_mk2', 'doubleaction', 'raypistol', 'ceramicpistol', 'navyrevolver',
  'gadgetpistol', 'stungun', 'pistolxm3',
  'microsmg', 'smg', 'smg_mk2', 'assaultsmg', 'combatpdw', 'machinepistol', 'minismg', 'raycarbine', 'tecpistol',
  'pumpshotgun', 'pumpshotgun_mk2', 'sawnoffshotgun', 'assaultshotgun', 'bullpupshotgun', 'musket', 'heavyshotgun', 'dbshotgun',
  'autoshotgun', 'combatshotgun',
  'assaultrifle', 'assaultrifle_mk2', 'carbinerifle', 'carbinerifle_mk2', 'advancedrifle', 'specialcarbine', 'specialcarbine_mk2',
  'bullpuprifle', 'bullpuprifle_mk2', 'compactrifle', 'militaryrifle', 'heavyrifle', 'tacticalrifle',
  'mg', 'combatmg', 'combatmg_mk2', 'gusenberg',
  'sniperrifle', 'heavysniper', 'heavysniper_mk2', 'marksmanrifle', 'marksmanrifle_mk2', 'precisionrifle',
  'rpg', 'grenadelauncher', 'minigun', 'firework', 'railgun', 'hominglauncher', 'compactlauncher', 'rayminigun', 'emplauncher',
  'grenade', 'bzgas', 'molotov', 'stickybomb', 'proxmine', 'snowball', 'pipebomb', 'ball', 'smokegrenade', 'flare',
  'petrolcan', 'fireextinguisher',
  'run_over_by_car', 'rammed_by_car', 'fall', 'drowning', 'drowning_in_vehicle', 'explosion', 'fire', 'bleeding', 'exhaustion',
  'electric_fence', 'barbed_wire', 'animal', 'cougar', 'hit_by_water_cannon', 'heli_crash',
];

// The game's own string hash (Jenkins one-at-a-time over the lower-cased name).
function joaat(text) {
  let hash = 0;
  for (const ch of text.toLowerCase()) {
    hash = (hash + ch.charCodeAt(0)) >>> 0;
    hash = (hash + (hash << 10)) >>> 0;
    hash = (hash ^ (hash >>> 6)) >>> 0;
  }
  hash = (hash + (hash << 3)) >>> 0;
  hash = (hash ^ (hash >>> 11)) >>> 0;
  return (hash + (hash << 15)) >>> 0;
}

const BY_HASH = new Map(NAMES.map((name) => [joaat(`weapon_${name}`), name]));
const ROADKILL = new Set(['run_over_by_car', 'rammed_by_car']);

// GTA V names only: a RedM hash, a vehicle weapon or an addon gun comes back as "".
const weaponName = (hash) => BY_HASH.get(Number(hash) >>> 0) ?? '';

module.exports = { joaat, weaponName, ROADKILL };
