CREATE TYPE "public"."count_status" AS ENUM('draft', 'submitted');--> statement-breakpoint
CREATE TABLE "count_line" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "count_line_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"inventory_count_id" integer NOT NULL,
	"guide_item_id" integer,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"quantity" numeric NOT NULL,
	"section" text,
	"position" integer NOT NULL,
	"added_by_chef" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "count_line_guide_item_id_inventory_count_id_unique" UNIQUE("guide_item_id","inventory_count_id"),
	CONSTRAINT "count_line_name_trimmed" CHECK ("count_line"."name" ~ '^\S(.*\S)?$'),
	CONSTRAINT "count_line_unit_trimmed" CHECK ("count_line"."unit" ~ '^\S(.*\S)?$'),
	CONSTRAINT "count_line_section_trimmed" CHECK ("count_line"."section" ~ '^\S(.*\S)?$'),
	CONSTRAINT "count_line_quantity" CHECK ("count_line"."quantity" >= 0 and "count_line"."quantity" < 'Infinity')
);
--> statement-breakpoint
CREATE TABLE "guide_item" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "guide_item_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"vendor_id" integer NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"par" numeric,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guide_item_name_trimmed" CHECK ("guide_item"."name" ~ '^\S(.*\S)?$'),
	CONSTRAINT "guide_item_unit_trimmed" CHECK ("guide_item"."unit" ~ '^\S(.*\S)?$'),
	CONSTRAINT "guide_item_par" CHECK ("guide_item"."par" >= 0 and "guide_item"."par" < 1000000)
);
--> statement-breakpoint
CREATE TABLE "inventory_count" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inventory_count_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"business_date" date NOT NULL,
	"status" "count_status" DEFAULT 'draft' NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_count_restaurant_id_business_date_unique" UNIQUE("restaurant_id","business_date"),
	CONSTRAINT "inventory_count_photos" CHECK (jsonb_typeof("inventory_count"."photos") = 'array')
);
--> statement-breakpoint
CREATE TABLE "order_line" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_line_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"inventory_count_id" integer NOT NULL,
	"guide_item_id" integer,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"vendor_name" text NOT NULL,
	"vendor_name_chef" text,
	"par" numeric,
	"amount_app" integer,
	"amount_chef" integer,
	"count_at_edit" numeric,
	"added_by_chef" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_line_guide_item_id_inventory_count_id_unique" UNIQUE("guide_item_id","inventory_count_id"),
	CONSTRAINT "order_line_name_trimmed" CHECK ("order_line"."name" ~ '^\S(.*\S)?$'),
	CONSTRAINT "order_line_unit_trimmed" CHECK ("order_line"."unit" ~ '^\S(.*\S)?$'),
	CONSTRAINT "order_line_vendor_name_trimmed" CHECK ("order_line"."vendor_name" ~ '^\S(.*\S)?$'),
	CONSTRAINT "order_line_vendor_name_chef_trimmed" CHECK ("order_line"."vendor_name_chef" ~ '^\S(.*\S)?$'),
	CONSTRAINT "order_line_amounts" CHECK ("order_line"."par" >= 0 and "order_line"."par" < 1000000
        and "order_line"."amount_app" >= 0 and "order_line"."amount_chef" >= 0
        and "order_line"."count_at_edit" >= 0 and "order_line"."count_at_edit" < 'Infinity'),
	CONSTRAINT "order_line_chef_edit" CHECK ("order_line"."count_at_edit" is null or "order_line"."amount_chef" is not null),
	CONSTRAINT "order_line_amount_app" CHECK ("order_line"."par" is not null or "order_line"."amount_app" is null)
);
--> statement-breakpoint
CREATE TABLE "vendor" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "vendor_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendor_name_trimmed" CHECK ("vendor"."name" ~ '^\S(.*\S)?$')
);
--> statement-breakpoint
ALTER TABLE "count_line" ADD CONSTRAINT "count_line_inventory_count_id_inventory_count_id_fk" FOREIGN KEY ("inventory_count_id") REFERENCES "public"."inventory_count"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "count_line" ADD CONSTRAINT "count_line_guide_item_id_guide_item_id_fk" FOREIGN KEY ("guide_item_id") REFERENCES "public"."guide_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_item" ADD CONSTRAINT "guide_item_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guide_item" ADD CONSTRAINT "guide_item_vendor_id_vendor_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_count" ADD CONSTRAINT "inventory_count_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_inventory_count_id_inventory_count_id_fk" FOREIGN KEY ("inventory_count_id") REFERENCES "public"."inventory_count"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_guide_item_id_guide_item_id_fk" FOREIGN KEY ("guide_item_id") REFERENCES "public"."guide_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vendor" ADD CONSTRAINT "vendor_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "count_line_name" ON "count_line" USING btree ("inventory_count_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "guide_item_name" ON "guide_item" USING btree ("restaurant_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "order_line_name" ON "order_line" USING btree ("inventory_count_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "vendor_name" ON "vendor" USING btree ("restaurant_id",lower("name"));