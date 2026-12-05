import { acceptInvite, getUser, handleAuthCallback, login, logout, requestPasswordRecovery, updateUser } from '@netlify/identity';
import Papa from 'papaparse';
import { FIELDS, normalizeStatus, PAGE_SIZE, plusDays, shiftOrderDateTime, STATUSES, TIME_ZONE, todayWib, validDate, validTime, WITA_TO_WIB_MINUTES } from './orders.js';

const byId = (id) => document.getElementById(id);
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const display = (value) => escape(value || '—');
const dateFormat = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const clockFormat = new Intl.DateTimeFormat('id-ID', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const numberFormat = new Intl.NumberFormat('id-ID');
const formatDate = (date) => date && validDate(date) ? dateFormat.format(new Date(`${date}T00:00:00Z`)) : '—';
const categoryTones = ['rose', 'violet', 'blue', 'amber', 'teal', 'coral', 'green'];
const featuredCategoryTones = new Map([
  ['starlight', 'rose'], ['skin event', 'violet'], ['skin epic', 'blue'],
  ['skin collector', 'amber'], ['battle pass', 'teal'],
]);
const currentFilters = { category: '', status: '', date: '', reseller: '', q: '', page: 1 };
let viewer = null;
let snapshot = null;
let pending;
let debounce;
let toastTimer;
let authMode = 'login';
let inviteToken = '';
let editedId = null;
let importMode = 'ai';
let drafts = [];
let screenshot = null;
let importGeneration = 0;
let emptyAction;

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function api(path, { method = 'GET', data, signal } = {}) {
  const response = await fetch(path, {
    method, signal, cache: 'no-store', credentials: 'same-origin',
    ...(data !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new ApiError(response.status, result?.error || 'Layanan belum dapat diakses. Silakan coba lagi.');
  return result;
}

function setError(id, message = '') {
  const node = byId(id);
  node.textContent = message;
  node.hidden = !message;
}

function toast(message) {
  const node = byId('toast');
  node.querySelector('span').textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 4200);
}

async function busy(button, text, task) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = text;
  try { await task(); }
  finally { button.disabled = false; button.textContent = original; }
}

function updateClock() {
  byId('clock').textContent = `${clockFormat.format(new Date()).replaceAll('.', ':')} WIB`;
}

function setSync(mode) {
  byId('sync').className = `live-tag ${mode === 'online' ? 'live' : mode === 'offline' ? 'offline' : ''}`;
  byId('sync-label').textContent = { online: 'Live Sync', offline: 'Sinkronisasi terputus', demo: 'Data contoh' }[mode] || 'Memuat antrian';
}

function showEmpty(title, message, actionLabel, action) {
  byId('empty-title').textContent = title;
  byId('empty-caption').textContent = message;
  byId('empty-action').textContent = actionLabel || '';
  byId('empty-action').hidden = !action;
  emptyAction = action;
  byId('empty').hidden = false;
  byId('queue-table').hidden = true;
  byId('mobile-orders').hidden = true;
  byId('pagination').hidden = true;
}

function showLoading() {
  byId('orders').innerHTML = `<tr><td colspan="${viewer ? 9 : 8}"><div class="skeleton"></div></td></tr>`.repeat(3);
  byId('mobile-orders').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  for (const id of ['orders', 'mobile-orders']) byId(id).setAttribute('aria-busy', 'true');
  byId('queue-table').hidden = false;
  byId('mobile-orders').hidden = false;
  byId('empty').hidden = true;
  byId('pagination').hidden = true;
}

function categoryIcon(value) {
  return !value ? 'grid' : /starlight/i.test(value) ? 'star' : /pass/i.test(value) ? 'list' : /skin/i.test(value) ? 'gem' : 'gift';
}

function categoryTone(value) {
  const name = String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!name) return '';
  const featured = featuredCategoryTones.get(name);
  if (featured) return `category-tone-${featured}`;
  let hash = 0;
  for (const character of name) hash = (Math.imul(hash, 31) + character.codePointAt(0)) >>> 0;
  return `category-tone-${categoryTones[hash % categoryTones.length]}`;
}

function setCategoryButtons(categories) {
  const group = byId('categories');
  const focused = group.contains(document.activeElement) ? document.activeElement.dataset.category : undefined;
  const list = Array.from(new Set(['', ...categories, ...(currentFilters.category ? [currentFilters.category] : [])]));
  if (list.join('\0') !== group.dataset.items) {
    group.dataset.items = list.join('\0');
    group.innerHTML = list.map((value) => `<button type="button" class="category ${categoryTone(value)}" data-category="${escape(value)}">${icon(categoryIcon(value))} ${escape(value || 'Semua Kategori')}</button>`).join('');
    Array.from(group.children).find((button) => button.dataset.category === focused)?.focus({ preventScroll: true });
  }
  for (const item of group.children) {
    const active = item.dataset.category === currentFilters.category;
    item.classList.toggle('active', active);
    item.setAttribute('aria-pressed', active);
  }
}

function badge(status) {
  const tone = Object.hasOwn(STATUSES, status) ? status : 'waiting';
  return `<span class="badge ${tone}"><span class="dot tone-${tone}"></span>${STATUSES[tone]}</span>`;
}

function editButton(row) {
  return viewer ? `<button type="button" class="icon-button row-edit" data-edit="${escape(row.id)}" aria-label="Edit pesanan ${escape(row.nickname)}">${icon('edit')}</button>` : '';
}

function senderMarkup(value) {
  return value ? `<span class="sender">${escape(value)}</span>` : '—';
}

function rowMarkup(row) {
  return `<tr class="${categoryTone(row.category)}"><td class="date">${formatDate(row.orderDate)}</td><td class="date">${formatDate(row.giftDate)}</td><td class="buyer-id">${display(row.buyerId)}</td><td class="buyer">${display(row.nickname)}</td><td class="sender-account">${senderMarkup(row.sender)}</td><td><div class="order-item">${display(row.item)}</div><span class="order-tag">${display(row.category)}</span></td><td class="reseller">${display(row.reseller)}</td><td>${badge(row.status)}</td>${viewer ? `<td>${editButton(row)}</td>` : ''}</tr>`;
}

function cardMarkup(row) {
  const fields = [['Buyer Nickname', display(row.nickname)], ['Buyer ID', `<span class="buyer-id">${display(row.buyerId)}</span>`], ['Sender Account', senderMarkup(row.sender), 'sender-account'], ['Order Date', formatDate(row.orderDate)], ['Gift Date (WIB)', formatDate(row.giftDate)], ['Reseller', display(row.reseller)]];
  return `<article class="mobile-card ${categoryTone(row.category)}"><header><div><h3>${display(row.item)}</h3><span class="order-tag">${display(row.category)}</span></div>${badge(row.status)}</header><dl>${fields.map(([name, value, className]) => `<div${className ? ` class="${className}"` : ''}><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>${viewer ? `<footer><span>Kelola order</span>${editButton(row)}</footer>` : ''}</article>`;
}

function renderPagination(result) {
  const first = (result.page - 1) * PAGE_SIZE + 1;
  const last = Math.min(first + PAGE_SIZE - 1, result.total);
  byId('page-summary').textContent = `Menampilkan ${numberFormat.format(first)}–${numberFormat.format(last)} dari ${numberFormat.format(result.total)}`;
  const pages = [...new Set([1, result.page - 1, result.page, result.page + 1, result.pages])].filter((page) => page >= 1 && page <= result.pages).sort((left, right) => left - right);
  const pageButton = (page, text, extra = '', label = `Halaman ${page}`) => `<button type="button" class="page-button ${extra}" data-page="${page}" aria-label="${label}" ${page < 1 || page > result.pages ? 'disabled' : ''}>${text}</button>`;
  byId('page-buttons').innerHTML = pageButton(result.page - 1, icon('chevron'), 'page-prev', 'Halaman sebelumnya') + pages.map((page, index) => `${index && page - pages[index - 1] > 1 ? '<span aria-hidden="true">…</span>' : ''}${pageButton(page, page, page === result.page ? 'current' : '')}`).join('') + pageButton(result.page + 1, icon('chevron'), '', 'Halaman berikutnya');
  byId('page-buttons').querySelector('.current')?.setAttribute('aria-current', 'page');
  byId('pagination').hidden = false;
}

function syncFilters() {
  byId('clear-search').hidden = !byId('search').value;
  byId('date-label').textContent = currentFilters.date ? formatDate(currentFilters.date) : 'Tanggal Gift (WIB)';
  byId('reset-filters').hidden = !Object.entries(currentFilters).some(([key, value]) => key !== 'page' && Boolean(value));
  for (const item of byId('statuses').children) {
    const active = item.dataset.status === currentFilters.status;
    item.classList.toggle('active', active);
    item.setAttribute('aria-pressed', active);
  }
}

function renderOrders(result) {
  currentFilters.page = result.page;
  setSync(result.demo ? 'demo' : 'online');
  for (const key of ['total', 'ready', 'waiting', 'done']) byId(`stat-${key}`).textContent = numberFormat.format(result.stats[key]);
  byId('stat-caption').textContent = currentFilters.category || 'Semua kategori';
  byId('result-chip').lastElementChild.textContent = `${numberFormat.format(result.total)} ${result.demo ? 'order contoh' : 'order'}`;
  setCategoryButtons(result.categories);
  const resellers = [...new Set([...result.resellers, ...(currentFilters.reseller ? [currentFilters.reseller] : [])])];
  const resellerSelect = byId('reseller-filter');
  if (resellerSelect.dataset.values !== resellers.join('\0')) {
    resellerSelect.dataset.values = resellers.join('\0');
    resellerSelect.innerHTML = `<option value="">Semua Reseller</option>${resellers.map((value) => `<option value="${escape(value)}">${escape(value)}</option>`).join('')}`;
  }
  resellerSelect.value = currentFilters.reseller;
  syncFilters();
  byId('action-head').hidden = !viewer;
  byId('orders').innerHTML = result.rows.map(rowMarkup).join('');
  byId('mobile-orders').innerHTML = result.rows.map(cardMarkup).join('');
  if (!result.rows.length) {
    const isFiltered = !byId('reset-filters').hidden;
    if (isFiltered) showEmpty('Pesanan tidak ditemukan', 'Coba Buyer ID atau nickname lain, atau reset filter yang sedang dipakai.', 'Reset filter', resetFilters);
    else if (viewer) showEmpty('Belum ada pesanan', 'Tambahkan order pertama secara manual, melalui CSV, atau dengan bantuan AI.', 'Tambah order', () => openOrder());
    else showEmpty('Belum ada pesanan', 'Pesanan akan muncul otomatis setelah dimasukkan oleh admin.');
    return;
  }
  byId('empty').hidden = true;
  byId('queue-table').hidden = false;
  byId('mobile-orders').hidden = false;
  renderPagination(result);
}

async function loadOrders({ silent = false, focusPage = false } = {}) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  const parameters = new URLSearchParams(Object.entries(currentFilters).filter(([, value]) => value));
  if (!silent && !snapshot) showLoading();
  for (const id of ['orders', 'mobile-orders']) byId(id).setAttribute('aria-busy', String(!silent));
  try {
    const result = await api(`${viewer ? '/api/admin/orders' : '/api/orders'}?${parameters}`, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (!silent || byId('sync').classList.contains('offline') || JSON.stringify(snapshot) !== JSON.stringify(result)) {
      snapshot = result;
      renderOrders(result);
      if (focusPage) byId('page-buttons').querySelector('.current')?.focus({ preventScroll: true });
    }
  } catch (error) {
    if (controller.signal.aborted) return;
    if (viewer && (error.status === 401 || error.status === 403)) {
      clearAdmin();
      toast(error.message);
      return;
    }
    setSync('offline');
    if (!silent || !snapshot) {
      byId('result-chip').lastElementChild.textContent = 'Belum tersambung';
      showEmpty('Antrian belum bisa dimuat', error.message, 'Coba lagi', () => loadOrders());
    }
  } finally {
    if (!controller.signal.aborted) for (const id of ['orders', 'mobile-orders']) byId(id).setAttribute('aria-busy', 'false');
    if (pending === controller) pending = undefined;
  }
}

function applyFilters(update) {
  Object.assign(currentFilters, { page: 1 }, update);
  setCategoryButtons(snapshot?.categories ?? []);
  syncFilters();
  loadOrders();
}

function resetFilters() {
  clearTimeout(debounce);
  byId('search').value = '';
  byId('gift-filter').value = '';
  byId('reseller-filter').value = '';
  applyFilters({ category: '', status: '', date: '', reseller: '', q: '' });
}

function openDialog(id) {
  const dialog = byId(id);
  if (!dialog.open) dialog.showModal();
}

function setAuthMode(mode) {
  authMode = mode;
  const content = {
    login: ['Masuk sebagai admin', 'Kelola antrian gift Shopatchell dengan akun admin.', 'Masuk'],
    recover: ['Atur ulang kata sandi', 'Masukkan email admin. Jika terdaftar, tautan pemulihan dikirim ke email tersebut.', 'Kirim tautan'],
    invite: ['Terima undangan admin', 'Buat kata sandi baru untuk mengaktifkan akun Shopatchell.', 'Aktifkan akun'],
    reset: ['Buat kata sandi baru', 'Gunakan minimal 8 karakter untuk kata sandi barumu.', 'Simpan kata sandi'],
    session: ['Panel admin', 'Kamu sedang masuk sebagai admin Shopatchell.', ''],
  }[mode];
  byId('auth-title').textContent = content[0];
  byId('auth-caption').textContent = content[1];
  byId('auth-submit').textContent = content[2];
  byId('auth-form').hidden = mode === 'session';
  byId('session-tools').hidden = mode !== 'session';
  byId('email-wrap').hidden = !['login', 'recover'].includes(mode);
  byId('auth-email').required = ['login', 'recover'].includes(mode);
  byId('password-wrap').hidden = mode === 'recover';
  byId('auth-password').required = mode !== 'recover';
  byId('auth-password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  byId('auth-password').minLength = mode === 'login' ? 1 : 8;
  byId('auth-password').value = '';
  byId('auth-switch').hidden = !['login', 'recover'].includes(mode);
  byId('auth-switch').textContent = mode === 'recover' ? 'Kembali ke login' : 'Lupa kata sandi?';
  setError('auth-error');
}

function changeViewer(user) {
  if (Boolean(viewer) === Boolean(user)) return;
  viewer = user;
  snapshot = null;
  byId('admin-tools').hidden = !viewer;
  byId('action-head').hidden = !viewer;
  byId('admin-button').querySelector('span').textContent = viewer ? 'Panel Admin' : 'Admin';
  showLoading();
  resetFilters();
}

function clearAdmin() {
  for (const id of ['order-dialog', 'import-dialog', 'delete-dialog']) if (byId(id).open) byId(id).close();
  byId('order-form').reset();
  resetImport();
  changeViewer(null);
}

async function confirmAdmin() {
  const session = await api('/api/admin/session');
  changeViewer(session);
}

async function restoreIdentity() {
  try {
    const callback = await handleAuthCallback();
    if (callback?.type === 'invite' || callback?.type === 'recovery') {
      inviteToken = callback.type === 'invite' ? callback.token : '';
      setAuthMode(callback.type === 'invite' ? 'invite' : 'reset');
      openDialog('auth-dialog');
      return;
    }
    if (await getUser()) await confirmAdmin();
  } catch (error) {
    if (error.status === 401 || error.status === 403) await logout().catch(() => {});
    if (window.location.hash) toast('Tautan akun tidak valid atau sudah kedaluwarsa.');
  }
}

function openOrder(row) {
  editedId = row?.id ?? null;
  const form = byId('order-form');
  form.reset();
  const defaults = { orderDate: todayWib(), status: 'waiting', reseller: 'Direct' };
  for (const field of Object.keys(FIELDS)) form.elements.namedItem(field).value = row?.[field] ?? defaults[field] ?? '';
  byId('category-suggestions').innerHTML = (snapshot?.categories ?? []).map((value) => `<option value="${escape(value)}"></option>`).join('');
  byId('order-title').textContent = editedId ? 'Edit Pesanan' : 'Input Manual';
  byId('delete-order').hidden = !editedId;
  setError('order-error');
  openDialog('order-dialog');
}

function resetImport() {
  importGeneration++;
  drafts = [];
  screenshot = null;
  byId('import-form').reset();
  byId('draft-preview').replaceChildren();
  byId('draft-preview').hidden = true;
  byId('image-name').textContent = 'PNG, JPG, atau WebP · maksimal 5 MB';
  byId('csv-name').textContent = 'Maksimal 500 order per file';
  setError('import-error');
}

function setImportStage() {
  const hasDrafts = Boolean(drafts.length);
  byId('ai-inputs').hidden = importMode !== 'ai' || hasDrafts;
  byId('csv-inputs').hidden = importMode !== 'csv' || hasDrafts;
  byId('import-submit').textContent = hasDrafts ? 'Simpan ke antrian' : importMode === 'ai' ? 'Buat draft' : 'Tinjau CSV';
}

function openImport(mode) {
  importMode = mode;
  resetImport();
  byId('import-title').textContent = mode === 'ai' ? 'Smart Input AI' : 'Impor CSV';
  byId('import-icon').innerHTML = `<use href="#i-${mode === 'ai' ? 'sparkle' : 'upload'}"/>`;
  byId('import-caption').textContent = mode === 'ai' ? 'Ubah chat atau screenshot menjadi draft. Periksa tanggal dan jam WIB sebelum menyimpan.' : 'Impor pesanan dari Excel atau Google Sheets. Gunakan jam WIB pada kolom orderTime.';
  setImportStage();
  openDialog('import-dialog');
}

const aliases = {
  kategor: 'category', kategori: 'category', category: 'category', item: 'item', itemskin: 'item', skin: 'item', namaskin: 'item',
  nickname: 'nickname', buyernickname: 'nickname', buyer: 'nickname', namapembeli: 'nickname', buyerid: 'buyerId', fullbuyerid: 'buyerId',
  sender: 'sender', senderaccount: 'sender', senderacc: 'sender', reseller: 'reseller', orderdate: 'orderDate', tanggalorder: 'orderDate',
  giftdate: 'giftDate', giftdatewib: 'giftDate', tanggalgift: 'giftDate', tanggalgiftwib: 'giftDate',
  ordertime: 'orderTime', jamorder: 'orderTime', jamorderwib: 'orderTime', jamorderwita: 'orderTimeWita',
  status: 'status', statusantrian: 'status', notes: 'notes', catatan: 'notes', catataninternal: 'notes',
};

function csvDate(value) {
  const text = value.trim();
  const date = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  return date ? `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}` : text;
}

async function csvOrders() {
  const file = byId('csv').files[0];
  if (!file) throw new Error('Pilih file CSV terlebih dahulu.');
  if (file.size > 600_000) throw new Error('File CSV terlalu besar. Maksimal 600 KB.');
  const parsed = Papa.parse(await file.text(), { header: true, skipEmptyLines: 'greedy', transformHeader: (label) => {
    const key = label.toLowerCase().replace(/[^a-z0-9]/g, '');
    return Object.hasOwn(aliases, key) ? aliases[key] : key;
  } });
  if (parsed.errors.length) throw new Error('CSV tidak dapat dibaca. Pastikan semua baris menggunakan kolom yang sama.');
  if (!['category', 'item', 'nickname', 'orderDate'].every((key) => parsed.meta.fields.includes(key))) throw new Error('CSV harus memiliki kolom category, item, nickname, dan orderDate. Unduh template untuk contohnya.');
  if (!parsed.data.length || parsed.data.length > 500) throw new Error('File harus memuat 1 sampai 500 pesanan.');
  return parsed.data.map((entry) => {
    const draft = Object.fromEntries(Object.keys(FIELDS).map((key) => {
      let value = String(entry[key] ?? '').trim();
      if (key === 'giftDate' || key === 'orderDate') value = csvDate(value);
      if (key === 'status') value = normalizeStatus(value) || value || 'waiting';
      return [key, value];
    }));
    if (!draft.orderTime && entry.orderTimeWita) {
      draft.orderTime = entry.orderTimeWita.trim();
      if (validDate(draft.orderDate) && validTime(draft.orderTime)) {
        Object.assign(draft, shiftOrderDateTime(draft.orderDate, draft.orderTime, WITA_TO_WIB_MINUTES));
      }
    }
    return draft;
  });
}

function setScreenshot(file) {
  if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
    screenshot = null;
    byId('screenshot').value = '';
    byId('image-name').textContent = 'PNG, JPG, atau WebP · maksimal 5 MB';
    setError('import-error', 'Gunakan gambar PNG, JPG, atau WebP maksimal 5 MB.');
    return;
  }
  screenshot = file || null;
  byId('image-name').textContent = screenshot ? screenshot.name || 'Screenshot dari clipboard' : 'PNG, JPG, atau WebP · maksimal 5 MB';
  setError('import-error');
}

async function aiOrders() {
  const text = byId('chat').value.trim();
  if (!text && !screenshot) throw new Error('Tambahkan chat pesanan atau screenshot.');
  let image;
  if (screenshot) {
    const file = screenshot;
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Screenshot gagal dibaca.'));
      reader.readAsDataURL(file);
    });
    image = { mimeType: file.type, data: url.split(',')[1] };
  }
  const result = await api('/api/admin/ai', { method: 'POST', data: { text, image } });
  if (!result.orders.length) throw new Error('Tidak ada order yang terbaca. Coba tambahkan informasi yang lebih jelas.');
  return result.orders;
}

function draftInput(key, value, index) {
  const attributes = `class="field" data-draft="${index}" data-field="${key}"`;
  if (key === 'status') return `<select ${attributes}>${Object.entries(STATUSES).map(([status, label]) => `<option value="${status}" ${status === value ? 'selected' : ''}>${label}</option>`).join('')}</select>`;
  const type = ['orderDate', 'giftDate'].includes(key) ? 'date' : key === 'orderTime' ? 'time' : 'text';
  return `<input ${attributes} type="${type}" value="${escape(value)}">`;
}

function renderDrafts() {
  const preview = byId('draft-preview');
  const visibleDrafts = importMode === 'ai' ? drafts : drafts.slice(0, 10);
  preview.innerHTML = `<p class="draft-caption">${drafts.length} draft untuk diperiksa${importMode === 'csv' && drafts.length > 10 ? ' · 10 pertama ditampilkan' : ''}</p>${visibleDrafts.map((row, index) => `<details class="draft" ${index === 0 ? 'open' : ''}><summary>${index + 1}. ${escape(row.item || 'Item belum diisi')} · ${escape(row.nickname || 'Nickname belum diisi')}</summary><div class="draft-fields">${Object.entries(FIELDS).map(([key, label]) => `<label>${label}${draftInput(key, row[key] ?? '', index)}</label>`).join('')}</div>${importMode === 'ai' ? `<button type="button" class="text-button" data-remove-draft="${index}">Buang draft ini</button>` : ''}</details>`).join('')}<button type="button" class="text-button" id="restart-import">Kembali ke sumber</button>`;
  preview.hidden = false;
}

function downloadCsvTemplate() {
  const csv = `${Object.keys(FIELDS).join(',')}\nStarlight,Starlight Basic,ContohPembeli,,ContohSender,Direct,${todayWib()},,16:30,waiting,\n`;
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'shopatchell-template.csv' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId('categories').addEventListener('click', (event) => {
  const button = event.target.closest('[data-category]');
  if (button) applyFilters({ category: button.dataset.category });
});
byId('statuses').addEventListener('click', (event) => {
  const button = event.target.closest('[data-status]');
  if (button) applyFilters({ status: button.dataset.status });
});
byId('search').addEventListener('input', () => {
  clearTimeout(debounce);
  syncFilters();
  debounce = setTimeout(() => applyFilters({ q: byId('search').value.trim() }), 230);
});
byId('search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(debounce);
  applyFilters({ q: byId('search').value.trim() });
});
byId('clear-search').addEventListener('click', () => {
  clearTimeout(debounce);
  byId('search').value = '';
  byId('search').focus();
  applyFilters({ q: '' });
});
byId('gift-filter').addEventListener('change', (event) => applyFilters({ date: event.target.value }));
byId('reseller-filter').addEventListener('change', (event) => applyFilters({ reseller: event.target.value }));
byId('reset-filters').addEventListener('click', resetFilters);
byId('empty-action').addEventListener('click', () => emptyAction?.());
byId('page-buttons').addEventListener('click', (event) => {
  const button = event.target.closest('[data-page]');
  if (!button || !snapshot) return;
  currentFilters.page = Number(button.dataset.page);
  loadOrders({ focusPage: true });
});

for (const parent of [byId('orders'), byId('mobile-orders')]) {
  parent.addEventListener('click', (event) => {
    const edit = event.target.closest('[data-edit]');
    const row = edit && viewer && snapshot?.rows.find(({ id }) => id === edit.dataset.edit);
    if (row) openOrder(row);
  });
}
for (const close of document.querySelectorAll('[data-close]')) close.addEventListener('click', () => close.closest('dialog').close());
byId('admin-button').addEventListener('click', () => {
  if (!viewer && inviteToken) setAuthMode('invite');
  else setAuthMode(viewer ? 'session' : 'login');
  openDialog('auth-dialog');
});
byId('auth-switch').addEventListener('click', () => setAuthMode(authMode === 'login' ? 'recover' : 'login'));
byId('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  setError('auth-error');
  const mode = authMode;
  await busy(byId('auth-submit'), 'Memproses…', async () => {
    const email = byId('auth-email').value;
    const password = byId('auth-password').value;
    try {
      if (mode === 'recover') {
        await requestPasswordRecovery(email);
        byId('auth-dialog').close();
        toast('Jika email terdaftar, tautan pemulihan sudah dikirim.');
        return;
      }
      if (mode === 'invite') {
        await acceptInvite(inviteToken, password);
        inviteToken = '';
      } else if (mode === 'reset') await updateUser({ password });
      else await login(email, password);
      await confirmAdmin();
      byId('auth-dialog').close();
      toast(mode === 'reset' ? 'Kata sandi diperbarui.' : 'Berhasil masuk sebagai admin.');
    } catch (error) {
      if (error instanceof ApiError && [401, 403].includes(error.status)) await logout().catch(() => {});
      setError('auth-error', error instanceof ApiError ? error.message : mode === 'login' ? 'Tidak bisa masuk. Periksa email dan kata sandi.' : 'Permintaan akun tidak berhasil. Coba lagi atau minta tautan baru.');
    } finally { byId('auth-password').value = ''; }
  });
});
byId('logout').addEventListener('click', () => busy(byId('logout'), 'Keluar…', async () => {
  try {
    await logout();
    byId('auth-dialog').close();
    clearAdmin();
    toast('Kamu sudah keluar dari panel admin.');
  } catch { toast('Tidak bisa keluar. Coba lagi.'); }
}));
byId('new-order').addEventListener('click', () => openOrder());
byId('add-week').addEventListener('click', () => {
  const form = byId('order-form');
  const orderDate = form.elements.namedItem('orderDate').value;
  if (validDate(orderDate)) form.elements.namedItem('giftDate').value = plusDays(orderDate, 7);
  else form.elements.namedItem('orderDate').reportValidity();
});
byId('order-form').addEventListener('submit', (event) => {
  event.preventDefault();
  setError('order-error');
  const data = Object.fromEntries(new FormData(event.currentTarget));
  const id = editedId;
  busy(byId('order-submit'), 'Menyimpan…', async () => {
    try {
      await api(id ? `/api/admin/orders/${id}` : '/api/admin/orders', { method: id ? 'PATCH' : 'POST', data });
      byId('order-dialog').close();
      toast(id ? 'Pesanan diperbarui.' : 'Pesanan ditambahkan.');
      if (id) loadOrders(); else resetFilters();
    } catch (error) { setError('order-error', error.message); }
  });
});
byId('delete-order').addEventListener('click', () => { setError('delete-error'); openDialog('delete-dialog'); });
byId('confirm-delete').addEventListener('click', () => busy(byId('confirm-delete'), 'Menghapus…', async () => {
  try {
    await api(`/api/admin/orders/${editedId}`, { method: 'DELETE' });
    byId('delete-dialog').close();
    byId('order-dialog').close();
    toast('Pesanan dihapus.');
    loadOrders();
  } catch (error) { setError('delete-error', error.message); }
}));
byId('open-ai').addEventListener('click', () => openImport('ai'));
byId('open-csv').addEventListener('click', () => openImport('csv'));
byId('import-dialog').addEventListener('close', () => { if (!byId('import-dialog').open) resetImport(); });
byId('screenshot').addEventListener('change', (event) => setScreenshot(event.target.files[0]));
byId('csv').addEventListener('change', (event) => { byId('csv-name').textContent = event.target.files[0]?.name || 'Maksimal 500 order per file'; });
byId('csv-template').addEventListener('click', downloadCsvTemplate);
byId('import-dialog').addEventListener('paste', (event) => {
  if (importMode !== 'ai' || drafts.length) return;
  const image = Array.from(event.clipboardData?.items ?? []).find((item) => item.kind === 'file' && item.type.startsWith('image/'));
  if (image) { event.preventDefault(); setScreenshot(image.getAsFile()); }
});
byId('draft-preview').addEventListener('input', (event) => {
  const { draft, field } = event.target.dataset;
  if (drafts[draft] && Object.hasOwn(FIELDS, field)) drafts[draft][field] = event.target.value;
});
byId('draft-preview').addEventListener('click', (event) => {
  const remove = event.target.closest('[data-remove-draft]');
  if (remove) {
    drafts.splice(Number(remove.dataset.removeDraft), 1);
    if (drafts.length) renderDrafts(); else byId('draft-preview').hidden = true;
  } else if (event.target.id === 'restart-import') {
    drafts = [];
    byId('draft-preview').hidden = true;
    setError('import-error');
  }
  setImportStage();
});
byId('import-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  setError('import-error');
  const generation = importGeneration;
  await busy(byId('import-submit'), 'Memproses…', async () => {
    try {
      if (!drafts.length) {
        const extracted = await (importMode === 'ai' ? aiOrders() : csvOrders());
        if (generation === importGeneration && byId('import-dialog').open) {
          drafts = extracted;
          renderDrafts();
        }
      } else {
        const { count } = await api('/api/admin/import', { method: 'POST', data: drafts });
        if (generation === importGeneration) byId('import-dialog').close();
        toast(`${count} pesanan ditambahkan.`);
        resetFilters();
      }
    } catch (error) {
      if (generation !== importGeneration) return;
      setError('import-error', error.message);
      const line = Number(error.message.match(/^Baris (\d+):/)?.[1]);
      const details = byId('draft-preview').querySelectorAll('details')[line - 1];
      if (details) details.open = true;
    }
  });
  setImportStage();
});

updateClock();
setInterval(updateClock, 1000);
setInterval(() => { if (!document.hidden && snapshot && !pending && !document.querySelector('dialog[open]')) loadOrders({ silent: true }); }, 30_000);
loadOrders();
restoreIdentity();
