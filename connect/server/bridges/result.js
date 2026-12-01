'use strict';

// A Lua export returning several values arrives as an array, so `[false, 'weight']` would read as true.
const first = (value) => (Array.isArray(value) ? value[0] : value);
const second = (value) => (Array.isArray(value) ? value[1] : undefined);

module.exports = { first, second };
