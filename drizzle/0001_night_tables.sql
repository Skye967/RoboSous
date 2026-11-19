CREATE TYPE "public"."service" AS ENUM('dinner');--> statement-breakpoint
CREATE TYPE "public"."weather_condition" AS ENUM('clear', 'cloudy', 'rain', 'storm');--> statement-breakpoint
CREATE TABLE "dish_sale" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dish_sale_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"service_record_id" integer NOT NULL,
	"dish_id" integer,
	"pos_name" text NOT NULL,
	"qty" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dish_sale_service_record_id_pos_name_unique" UNIQUE("service_record_id","pos_name"),
	CONSTRAINT "dish_sale_pos_name_trimmed" CHECK ("dish_sale"."pos_name" ~ '^\S(.*\S)?$'),
	CONSTRAINT "dish_sale_qty" CHECK ("dish_sale"."qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "item_count" (
	"service_forecast_id" integer NOT NULL,
	"recipe_id" integer NOT NULL,
	"amount" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_count_service_forecast_id_recipe_id_pk" PRIMARY KEY("service_forecast_id","recipe_id"),
	CONSTRAINT "item_count_amount" CHECK ("item_count"."amount" >= 0 and "item_count"."amount" < 'Infinity')
);
--> statement-breakpoint
CREATE TABLE "prep_item" (
	"prep_list_id" integer NOT NULL,
	"recipe_id" integer NOT NULL,
	"forecast_amount" numeric NOT NULL,
	"batches_app" numeric NOT NULL,
	"batches_chef" numeric,
	"note" text,
	"done" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prep_item_prep_list_id_recipe_id_pk" PRIMARY KEY("prep_list_id","recipe_id"),
	CONSTRAINT "prep_item_amounts" CHECK ("prep_item"."forecast_amount" >= 0 and "prep_item"."forecast_amount" < 'Infinity'
        and "prep_item"."batches_app" >= 0 and "prep_item"."batches_app" < 'Infinity'
        and "prep_item"."batches_chef" >= 0 and "prep_item"."batches_chef" < 'Infinity')
);
--> statement-breakpoint
CREATE TABLE "prep_list" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "prep_list_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"service_forecast_id" integer NOT NULL,
	"printed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prep_list_service_forecast_id_unique" UNIQUE("service_forecast_id")
);
--> statement-breakpoint
CREATE TABLE "service_forecast" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "service_forecast_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"date" date NOT NULL,
	"service" "service" DEFAULT 'dinner' NOT NULL,
	"booked" integer,
	"covers" integer,
	"walk_ins_app" integer,
	"walk_ins_chef" integer,
	"temp_app" integer,
	"temp_chef" integer,
	"condition_app" "weather_condition",
	"condition_chef" "weather_condition",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_forecast_restaurant_id_date_service_unique" UNIQUE("restaurant_id","date","service"),
	CONSTRAINT "service_forecast_counts" CHECK ("service_forecast"."booked" >= 0 and "service_forecast"."covers" >= 0 and "service_forecast"."walk_ins_app" >= 0
        and "service_forecast"."walk_ins_chef" >= 0),
	CONSTRAINT "service_forecast_covers" CHECK ("service_forecast"."covers" is null or ("service_forecast"."booked" is not null
        and coalesce("service_forecast"."walk_ins_chef", "service_forecast"."walk_ins_app") is not null))
);
--> statement-breakpoint
CREATE TABLE "service_record" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "service_record_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"date" date NOT NULL,
	"service" "service" DEFAULT 'dinner' NOT NULL,
	"service_report" jsonb NOT NULL,
	"covers" integer NOT NULL,
	"reservations" integer,
	"temp" integer,
	"condition" "weather_condition",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_record_restaurant_id_date_service_unique" UNIQUE("restaurant_id","date","service"),
	CONSTRAINT "service_record_counts" CHECK ("service_record"."covers" >= 0 and "service_record"."reservations" >= 0
        and "service_record"."reservations" <= "service_record"."covers")
);
--> statement-breakpoint
ALTER TABLE "restaurant" RENAME COLUMN "seats_inside" TO "seats";--> statement-breakpoint
ALTER TABLE "restaurant" DROP CONSTRAINT "restaurant_seats";--> statement-breakpoint
ALTER TABLE "dish_sale" ADD CONSTRAINT "dish_sale_service_record_id_service_record_id_fk" FOREIGN KEY ("service_record_id") REFERENCES "public"."service_record"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_sale" ADD CONSTRAINT "dish_sale_dish_id_dish_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dish"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_count" ADD CONSTRAINT "item_count_service_forecast_id_service_forecast_id_fk" FOREIGN KEY ("service_forecast_id") REFERENCES "public"."service_forecast"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item_count" ADD CONSTRAINT "item_count_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_item" ADD CONSTRAINT "prep_item_prep_list_id_prep_list_id_fk" FOREIGN KEY ("prep_list_id") REFERENCES "public"."prep_list"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_item" ADD CONSTRAINT "prep_item_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prep_list" ADD CONSTRAINT "prep_list_service_forecast_id_service_forecast_id_fk" FOREIGN KEY ("service_forecast_id") REFERENCES "public"."service_forecast"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_forecast" ADD CONSTRAINT "service_forecast_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_record" ADD CONSTRAINT "service_record_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dish_pos_name" ON "dish" USING btree ("restaurant_id",lower("pos_name")) WHERE "dish"."active";--> statement-breakpoint
ALTER TABLE "restaurant" DROP COLUMN "has_patio";--> statement-breakpoint
ALTER TABLE "restaurant" DROP COLUMN "seats_patio";--> statement-breakpoint
ALTER TABLE "dish" ADD CONSTRAINT "dish_pos_name_trimmed" CHECK ("dish"."pos_name" ~ '^\S(.*\S)?$');--> statement-breakpoint
ALTER TABLE "restaurant" ADD CONSTRAINT "restaurant_seats" CHECK ("restaurant"."seats" >= 0);