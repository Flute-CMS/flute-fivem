'use strict';

const SUPPORTED = ['en', 'ru', 'uk'];

function createLocale(fx, config) {
  const loaded = new Map();
  const load = (code) => {
    if (!loaded.has(code)) {
      let table = {};
      try {
        table = JSON.parse(fx.readFile(`locales/${code}.json`) ?? '{}');
      } catch (error) {
        fx.warn(`locales/${code}.json is broken: ${error.message}`);
      }
      loaded.set(code, table);
    }
    return loaded.get(code);
  };

  const code = () => (SUPPORTED.includes(config().locale) ? config().locale : 'en');

  function t(key, vars = {}) {
    const text = load(code())[key] ?? load('en')[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in vars ? String(vars[name]) : match));
  }

  const table = (keys) => Object.fromEntries(keys.map((key) => [key, t(key)]));

  return { t, table, code };
}

const formatUtc = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

module.exports = { createLocale, formatUtc };
