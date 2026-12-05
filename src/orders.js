export const TIME_ZONE = 'Asia/Jakarta';
export const WITA_TO_WIB_MINUTES = -60;
export const PAGE_SIZE = 20;

export const STATUSES = {
  waiting: 'Waiting Follow',
  ready: 'Berteman 7 Hari',
  done: 'Done / Terkirim',
};

export const FIELDS = {
  category: 'Kategori', item: 'Item / Skin', nickname: 'Buyer Nickname', buyerId: 'Buyer ID',
  sender: 'Sender Account', reseller: 'Reseller', orderDate: 'Order Date', giftDate: 'Gift Date (WIB)',
  orderTime: 'Jam Order (WIB)', status: 'Status', notes: 'Catatan Internal',
};

export function todayWib(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function plusDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function validTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function shiftOrderDateTime(orderDate, orderTime, offsetMinutes) {
  if (!orderTime) return { orderDate, orderTime };
  const minutesPerDay = 24 * 60;
  const minutes = Number(orderTime.slice(0, 2)) * 60 + Number(orderTime.slice(3)) + offsetMinutes;
  const localMinutes = (minutes + minutesPerDay) % minutesPerDay;
  const hours = String(Math.floor(localMinutes / 60)).padStart(2, '0');
  const remainder = String(localMinutes % 60).padStart(2, '0');
  return { orderDate: plusDays(orderDate, Math.floor(minutes / minutesPerDay)), orderTime: `${hours}:${remainder}` };
}

export function normalizeStatus(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (['waiting', 'waiting follow', 'menunggu'].includes(text)) return 'waiting';
  if (['ready', 'berteman 7 hari', 'siap'].includes(text)) return 'ready';
  if (['done', 'done / terkirim', 'terkirim'].includes(text)) return 'done';
  return '';
}
