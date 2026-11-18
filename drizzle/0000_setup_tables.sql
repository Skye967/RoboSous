CREATE TYPE "public"."container" AS ENUM('sixth_pan_2_5in', 'sixth_pan_4in', 'sixth_pan_6in', 'third_pan_2_5in', 'third_pan_4in', 'third_pan_6in', 'half_pan_2_5in', 'half_pan_4in', 'half_pan_6in', 'full_pan_2_5in', 'full_pan_4in', 'full_pan_6in', 'pint_deli', 'quart_deli', 'cambro_2qt', 'cambro_4qt', 'cambro_6qt', 'cambro_8qt', 'cambro_12qt', 'cambro_22qt', 'squeeze_bottle', 'each');--> statement-breakpoint
CREATE TYPE "public"."prep_type" AS ENUM('forecast', 'par');--> statement-breakpoint
CREATE TABLE "dish" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "dish_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"name" text NOT NULL,
	"pos_name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"special" boolean DEFAULT false NOT NULL,
	"estimate" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dish_estimate" CHECK ("dish"."estimate" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dish_component" (
	"dish_id" integer NOT NULL,
	"recipe_id" integer NOT NULL,
	"servings" numeric NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dish_component_dish_id_recipe_id_pk" PRIMARY KEY("dish_id","recipe_id"),
	CONSTRAINT "dish_component_servings" CHECK ("dish_component"."servings" > 0 and "dish_component"."servings" < 'Infinity')
);
--> statement-breakpoint
CREATE TABLE "recipe" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "recipe_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"restaurant_id" integer NOT NULL,
	"name" text NOT NULL,
	"prep_type" "prep_type" NOT NULL,
	"container" "container" NOT NULL,
	"containers_per_batch" numeric NOT NULL,
	"servings_per_batch" integer,
	"par" numeric,
	"min_level" numeric,
	"prep_minutes" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recipe_kind" CHECK (("recipe"."prep_type" = 'forecast' and "recipe"."servings_per_batch" is not null and "recipe"."min_level" is null)
        or ("recipe"."prep_type" = 'par' and "recipe"."par" is not null and "recipe"."servings_per_batch" is null)),
	CONSTRAINT "recipe_amounts" CHECK ("recipe"."containers_per_batch" > 0 and "recipe"."containers_per_batch" < 'Infinity'
        and "recipe"."servings_per_batch" > 0
        and "recipe"."par" > 0 and "recipe"."par" < 'Infinity'
        and "recipe"."min_level" > 0 and "recipe"."min_level" <= "recipe"."par"
        and "recipe"."prep_minutes" >= 0)
);
--> statement-breakpoint
CREATE TABLE "restaurant" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "restaurant_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"zip" text NOT NULL,
	"has_patio" boolean DEFAULT false NOT NULL,
	"seats_inside" integer NOT NULL,
	"seats_patio" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "restaurant_seats" CHECK ("restaurant"."seats_inside" >= 0 and "restaurant"."seats_patio" >= 0)
);
--> statement-breakpoint
ALTER TABLE "dish" ADD CONSTRAINT "dish_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_component" ADD CONSTRAINT "dish_component_dish_id_dish_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dish"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dish_component" ADD CONSTRAINT "dish_component_recipe_id_recipe_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipe"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recipe" ADD CONSTRAINT "recipe_restaurant_id_restaurant_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurant"("id") ON DELETE no action ON UPDATE no action;