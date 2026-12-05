CREATE TABLE "care_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"day" date NOT NULL,
	"kind" text NOT NULL,
	"crop_id" text,
	"crop_name" text DEFAULT '' NOT NULL,
	"amount" numeric(8, 2),
	"unit" text,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "care_log_kind" CHECK ("care_log"."kind" in ('started-indoors', 'sowed', 'hardened-off', 'planted', 'thinned', 'watered', 'fertilized', 'weeded', 'pest', 'harvested', 'note')),
	CONSTRAINT "care_log_unit" CHECK ("care_log"."unit" is null or "care_log"."unit" in ('lb', 'oz', 'count')),
	CONSTRAINT "care_log_amount" CHECK (("care_log"."amount" is null) = ("care_log"."unit" is null)),
	CONSTRAINT "care_log_crop_name" CHECK (char_length("care_log"."crop_name") <= 60)
);
--> statement-breakpoint
ALTER TABLE "care_log" ADD CONSTRAINT "care_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "care_log_user_day_idx" ON "care_log" USING btree ("user_id","day");