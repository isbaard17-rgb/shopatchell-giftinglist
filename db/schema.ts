import { check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const orders = pgTable('orders', {
  id: uuid().defaultRandom().primaryKey(),
  category: text().notNull(),
  item: text().notNull(),
  nickname: text().notNull(),
  buyerId: text('buyer_id').notNull().default(''),
  sender: text().notNull().default(''),
  reseller: text().notNull().default('Direct'),
  orderDate: date('order_date').notNull(),
  giftDate: date('gift_date'),
  orderTime: text('order_time').notNull().default(''),
  status: text().notNull().default('waiting'),
  notes: text().notNull().default(''),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('orders_date_idx').on(table.orderDate, table.orderTime, table.id),
  index('orders_buyer_id_idx').on(table.buyerId),
  check('orders_valid_status', sql`${table.status} in ('waiting', 'ready', 'done')`),
]);
