CREATE TABLE "user_seeds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"crop_id" text,
	"crop_name" text NOT NULL,
	"variety" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'have' NOT NULL,
	"favourite" boolean DEFAULT false NOT NULL,
	"packets" smallint,
	"packet_year" smallint,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_seeds_status" CHECK ("user_seeds"."status" in ('have', 'want')),
	CONSTRAINT "user_seeds_packets" CHECK ("user_seeds"."packets" is null or "user_seeds"."packets" between 0 and 99),
	CONSTRAINT "user_seeds_crop_name" CHECK (char_length("user_seeds"."crop_name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "user_seeds" ADD CONSTRAINT "user_seeds_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_seeds_user_id_idx" ON "user_seeds" USING btree ("user_id");