'use strict';
// Pure helpers for the menu tree, shared by the page and the Node tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FluteTree = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const PAGE_SIZE = 10;
  const TYPES = ['page', 'button', 'info', 'toggle'];

  const itemsOf = (page) => (Array.isArray(page?.items) ? page.items.filter((i) => i && typeof i.id === 'string' && TYPES.includes(i.type)) : []);

  // Ids of the pages from the root down to the one holding `id` (or to `id` itself when it is a page).
  function pathTo(root, id) {
    const walk = (page, trail) => {
      for (const item of itemsOf(page)) {
        if (item.id === id) return item.type === 'page' ? [...trail, item.id] : trail;
        if (item.type === 'page') {
          const found = walk(item, [...trail, item.id]);
          if (found) return found;
        }
      }
      return null;
    };
    return id ? walk(root, []) ?? [] : [];
  }

  // A page that no longer exists cuts the path there.
  function pageAt(root, path) {
    let page = root;
    const kept = [];
    for (const id of path) {
      const next = itemsOf(page).find((i) => i.id === id && i.type === 'page');
      if (!next) break;
      kept.push(id);
      page = next;
    }
    return { page, path: kept };
  }

  function slice(page, index) {
    const items = itemsOf(page);
    const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
    const at = Math.max(0, Math.min(index, pages - 1));
    return { items: items.slice(at * PAGE_SIZE, (at + 1) * PAGE_SIZE), index: at, pages };
  }

  const find = (root, id) => {
    for (const item of itemsOf(root)) {
      if (item.id === id) return item;
      const inner = item.type === 'page' ? find(item, id) : null;
      if (inner) return inner;
    }
    return null;
  };

  // Indexes of the rows the cursor can stand on: everything but info lines.
  const stops = (items) => items.flatMap((item, i) => (item.type === 'info' ? [] : [i]));

  const step = (list, cursor, delta) => {
    if (list.length === 0) return cursor;
    const at = Math.max(0, list.indexOf(cursor));
    return list[(at + delta + list.length) % list.length];
  };

  const safeImage = (url) => (typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url) ? url : null);

  return { pathTo, pageAt, slice, find, stops, step, safeImage, itemsOf, PAGE_SIZE };
});
