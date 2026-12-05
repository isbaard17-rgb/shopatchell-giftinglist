CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"category" text NOT NULL,
	"item" text NOT NULL,
	"nickname" text NOT NULL,
	"buyer_id" text DEFAULT '' NOT NULL,
	"sender" text DEFAULT '' NOT NULL,
	"reseller" text DEFAULT 'Direct' NOT NULL,
	"order_date" date NOT NULL,
	"gift_date" date,
	"order_time" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_valid_status" CHECK ("status" in ('waiting', 'ready', 'done'))
);
--> statement-breakpoint
CREATE INDEX "orders_date_idx" ON "orders" ("order_date","order_time","id");--> statement-breakpoint
CREATE INDEX "orders_buyer_id_idx" ON "orders" ("buyer_id");