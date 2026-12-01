'use strict';
/* global FluteTree, qrcode, GetParentResourceName */

const $ = (id) => document.getElementById(id);
const ALLOWED_TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'UL', 'OL', 'LI', 'SPAN', 'SMALL', 'H3', 'H4']);

let tree = null;
let path = [];
let pageIndex = 0;
let cursor = 0;
let view = null;
let labels = {};
let onYes = null;

const post = (name, body = {}) =>
  fetch(`https://${GetParentResourceName()}/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Site HTML is reduced to a few text tags with no attributes, so nothing in it can run or load.
function sanitize(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const clean = (node) => {
    const out = document.createDocumentFragment();
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) out.append(child.textContent);
      else if (child.nodeType === Node.ELEMENT_NODE) {
        if (ALLOWED_TAGS.has(child.tagName)) {
          const copy = document.createElement(child.tagName);
          copy.append(clean(child));
          out.append(copy);
        } else if (!['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT'].includes(child.tagName)) {
          out.append(clean(child));
        }
      }
    }
    return out;
  };
  return clean(doc.body.firstChild);
}

function iconButton(text, label, onClick) {
  const button = el('button', 'icon', text);
  button.type = 'button';
  button.setAttribute('aria-label', label ?? '');
  button.addEventListener('click', onClick);
  return button;
}

function hint(key, label) {
  const span = el('span', 'hint');
  span.append(el('kbd', '', key), label ?? '');
  return span;
}

function head(page) {
  const header = el('header', 'head');
  if (path.length) header.append(iconButton('‹', labels.menu_back, back));
  const titles = el('div', 'titles');
  if (path.length) titles.append(el('small', '', FluteTree.pageAt(tree, path.slice(0, -1)).page.label ?? ''));
  titles.append(el('h1', '', page.label ?? ''));
  header.append(titles, iconButton('✕', labels.menu_close, closeAll));
  return header;
}

function row(item, i) {
  const li = el('li', `row is-${item.type}${item.disabled ? ' is-off' : ''}${i === cursor ? ' is-focus' : ''}`);
  const text = el('span', 'text');
  text.append(el('b', '', item.label ?? item.label_short ?? item.id));
  if (item.description && item.type !== 'info') text.append(el('small', '', item.description));
  if (item.disabled && item.reason) text.append(el('small', 'reason', item.reason));
  li.append(text);
  if (item.type === 'page') li.append(el('span', 'chev', '›'));
  else if (item.type === 'toggle') li.append(el('span', `switch${item.value ? ' is-on' : ''}`));
  else if (item.price_label) li.append(el('span', 'price', item.price_label));
  if (item.type !== 'info') {
    li.addEventListener('mouseenter', () => focusRow(i));
    li.addEventListener('click', () => choose(item));
  }
  return li;
}

function foot(pages) {
  const footer = el('footer', 'foot');
  footer.append(hint('↑↓', labels.menu_move), hint('Enter', labels.menu_pick), hint('Esc', labels.menu_close));
  if (pages > 1) {
    const pager = el('span', 'pager');
    const prev = iconButton('‹', '', () => turnPage(-1));
    const next = iconButton('›', '', () => turnPage(1));
    prev.disabled = pageIndex === 0;
    next.disabled = pageIndex >= pages - 1;
    pager.append(prev, el('span', '', `${pageIndex + 1} / ${pages}`), next);
    footer.append(pager);
  }
  return footer;
}

function render() {
  const at = FluteTree.pageAt(tree, path);
  path = at.path;
  const { items, index, pages } = FluteTree.slice(at.page, pageIndex);
  pageIndex = index;
  const stops = FluteTree.stops(items);
  if (!stops.includes(cursor)) cursor = stops[0] ?? 0;
  view = { items, pages, stops };

  const parts = [head(at.page)];
  const image = FluteTree.safeImage(at.page.image);
  if (image) {
    const img = el('img', 'image');
    img.alt = '';
    img.src = image;
    parts.push(img);
  }
  if (typeof at.page.description === 'string' && at.page.description) {
    const about = el('div', 'about');
    about.append(sanitize(at.page.description));
    parts.push(about);
  }
  const list = el('ul', 'list');
  list.append(...items.map(row));
  if (items.length === 0) list.append(el('li', 'row is-info', labels.menu_empty));
  parts.push(list, foot(pages));
  $('menu').replaceChildren(...parts);
  $('menu').hidden = false;
}

// Moves the ring without rebuilding the page, so hovering keeps the list's scroll.
function focusRow(i) {
  cursor = i;
  const rows = $('menu').querySelectorAll('.list > li');
  rows.forEach((li, n) => li.classList.toggle('is-focus', n === i));
  rows[i]?.scrollIntoView({ block: 'nearest' });
}

function open(id) {
  path.push(id);
  pageIndex = 0;
  cursor = 0;
  render();
}

function back() {
  path.pop();
  pageIndex = 0;
  cursor = 0;
  render();
}

function turnPage(delta) {
  pageIndex += delta;
  cursor = 0;
  render();
}

function choose(item) {
  if (item.type === 'info' || item.disabled) return undefined;
  if (item.type === 'page') return open(item.id);
  if (item.type === 'toggle') return post('select', { id: item.id, payload: { value: !item.value } });
  if (item.action?.type === 'confirm' && item.action.text) return confirmDialog(item, item.action.text);
  return post('select', { id: item.id, payload: {} });
}

function showDialog({ title, text, price, url, yes, no }) {
  $('dialog-title').hidden = !title;
  $('dialog-title').textContent = title ?? '';
  $('dialog-text').textContent = text ?? '';
  $('dialog-price').hidden = !price;
  $('dialog-price').textContent = price ?? '';
  $('qr').hidden = !url;
  $('link-row').hidden = !url;
  if (url) {
    const code = qrcode(0, 'M');
    code.addData(url);
    code.make();
    $('qr').src = code.createDataURL(6, 2);
    $('link').value = url;
    $('copy').textContent = labels.menu_copy;
  }
  $('yes').hidden = !yes;
  $('yes').textContent = yes ?? '';
  $('no').textContent = no;
  $('shade').hidden = false;
}

function confirmDialog(item, text) {
  onYes = () => post('select', { id: item.id, payload: { confirmed: true } });
  showDialog({ title: item.label, text, price: item.price_label, yes: labels.menu_yes, no: labels.menu_no });
}

function urlDialog(url, hintText) {
  onYes = null;
  showDialog({ text: hintText ?? labels.menu_link_hint, url, no: labels.menu_close });
}

function closeDialog() {
  $('shade').hidden = true;
  onYes = null;
  if ($('menu').hidden) post('close');
}

function closeAll() {
  $('menu').hidden = true;
  $('shade').hidden = true;
  tree = null;
  post('close');
}

function toast(title, text, kind = '') {
  if (!title && !text) return;
  const node = el('div', `toast ${kind}`);
  if (title) node.append(el('strong', '', title));
  if (text) node.append(text);
  $('toasts').append(node);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => node.remove(), 6000);
}

function banner(title, subtitle, stay) {
  $('banner-title').textContent = title;
  $('banner-subtitle').textContent = subtitle ?? '';
  $('banner').hidden = false;
  clearTimeout(banner.timer);
  banner.timer = setTimeout(() => ($('banner').hidden = true), stay * 1000);
}

function result(message) {
  if (message.result === 'confirm' && message.confirm) {
    const text = typeof message.confirm === 'string' ? message.confirm : message.confirm.text;
    const item = (tree && FluteTree.find(tree, message.item_id)) || { id: message.item_id };
    return confirmDialog(item, text);
  }
  if (message.notify) toast(message.notify.title, message.notify.text);
  if (message.message) toast(null, message.message, message.result === 'error' ? 'error' : '');
  if (message.open_url?.url) urlDialog(message.open_url.url);
  return undefined;
}

window.addEventListener('message', ({ data }) => {
  if (!data || typeof data !== 'object') return;
  if (data.labels) labels = { ...labels, ...data.labels };
  switch (data.type) {
    case 'open':
      tree = data.root;
      path = FluteTree.pathTo(tree, data.start);
      pageIndex = 0;
      cursor = 0;
      render();
      break;
    case 'update':
      if (tree) {
        tree = data.root;
        render();
      }
      break;
    case 'result':
      result(data);
      break;
    case 'url':
      urlDialog(data.url, labels.menu_link_hint);
      break;
    case 'notify':
      toast(data.title, data.text);
      break;
    case 'title':
      banner(data.title, data.subtitle, data.stay ?? 5);
      break;
    case 'close':
      closeAll();
      break;
    default:
  }
});

$('no').addEventListener('click', closeDialog);
$('yes').addEventListener('click', () => {
  const action = onYes;
  closeDialog();
  if (action) action();
});
$('copy').addEventListener('click', () => {
  $('link').select();
  document.execCommand('copy');
  $('copy').textContent = labels.menu_copied;
});

function dialogKey(key) {
  if (key === 'Escape' || key === 'Backspace') closeDialog();
  else if (key === 'Enter' && onYes) $('yes').click();
  else return false;
  return true;
}

function menuKey(key) {
  if (key === 'Escape') closeAll();
  else if (key === 'Backspace' && path.length) back();
  else if ((key === 'ArrowUp' || key === 'ArrowDown') && view.stops.length) focusRow(FluteTree.step(view.stops, cursor, key === 'ArrowUp' ? -1 : 1));
  else if (key === 'ArrowLeft' && pageIndex > 0) turnPage(-1);
  else if (key === 'ArrowRight' && pageIndex < view.pages - 1) turnPage(1);
  else if (key === 'Enter' && view.items[cursor]) choose(view.items[cursor]);
  else return false;
  return true;
}

// Enter on a button the mouse focused would also click it, so a handled key is never passed on.
document.addEventListener('keydown', (event) => {
  if (event.target === $('link') && event.key !== 'Escape' && event.key !== 'Enter') return;
  const handled = !$('shade').hidden ? dialogKey(event.key) : !$('menu').hidden && menuKey(event.key);
  if (handled) event.preventDefault();
});
