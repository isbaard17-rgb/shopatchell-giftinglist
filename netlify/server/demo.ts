import { plusDays, todayWib } from '../../src/orders.js';

const examples = [
  ['Starlight', 'Starlight Basic', 'MochiTaro', 'Solara', 'Direct', 'ready'],
  ['Skin Event', 'Angela — Floral Elf', 'YuunaRose', 'Lumière', 'Moon Mart', 'waiting'],
  ['Battle Pass', 'M6 Pass', 'ItsuBun', 'Yuzuki', 'Direct', 'done'],
  ['Starlight', 'Starlight Premium', 'KiraNova', 'Solara', 'Cloud Shop', 'waiting'],
  ['Skin Event', 'Kagura — Water Lily', 'LunaPuff', 'Mitsuki', 'Direct', 'ready'],
  ['Skin Collector', 'Ruby — Prismatic Plume', 'NariNeko', 'Yuzuki', 'Moon Mart', 'done'],
  ['Skin Epic', 'Lunox — Eyes of Eternity', 'AsterBun', 'Lumière', 'Direct', 'ready'],
  ['Starlight', 'Starlight Basic', 'MikaPlum', 'Mitsuki', 'Cloud Shop', 'waiting'],
  ['Battle Pass', 'M6 Pass Plus', 'AoiSora', 'Solara', 'Direct', 'done'],
  ['Skin Event', 'Floryn — Paw Power', 'NekoFern', 'Yuzuki', 'Moon Mart', 'ready'],
  ['Starlight', 'Starlight Basic', 'SukiBerry', 'Solara', 'Direct', 'done'],
  ['Skin Epic', 'Chang’e — Vine Cradle', 'EriMallow', 'Mitsuki', 'Cloud Shop', 'waiting'],
];

export function demoOrders() {
  const today = todayWib();
  return [...examples, ...examples, ...examples.slice(0, 4)].map(([category, item, nickname, sender, reseller, status], index) => {
    const orderDate = plusDays(today, -Math.floor(index / 2) - 3);
    return {
      id: `contoh-${index + 1}`, category, item, nickname: index < examples.length ? nickname : `${nickname}${index + 1}`,
      sender, reseller, status, orderDate, giftDate: plusDays(orderDate, 7), orderTime: '16:30',
      buyerId: String(2903758200 + index * 47), notes: '',
    };
  });
}
