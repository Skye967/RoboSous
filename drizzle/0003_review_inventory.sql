ALTER TABLE "count_line" ADD COLUMN "changed_by_chef" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_count" ADD COLUMN "read_photos" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_count" ADD CONSTRAINT "inventory_count_read_photos" CHECK (jsonb_typeof("inventory_count"."read_photos") = 'array');--> statement-breakpoint
-- A count with lines was read before read_photos existed, so its pages are
-- taken as read, one added after its last read included.
UPDATE "inventory_count" SET "read_photos" = "photos" WHERE EXISTS (SELECT 1 FROM "count_line" WHERE "count_line"."inventory_count_id" = "inventory_count"."id");
