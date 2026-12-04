CREATE TABLE "freeze_stations" (
	"station_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"state" char(2) NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"elevation_ft" integer NOT NULL,
	"last_spring_32f" char(5),
	"first_fall_32f" char(5),
	"frost_free" boolean DEFAULT false NOT NULL,
	CONSTRAINT "freeze_stations_lat" CHECK ("freeze_stations"."latitude" between -90 and 90),
	CONSTRAINT "freeze_stations_lon" CHECK ("freeze_stations"."longitude" between -180 and 180),
	CONSTRAINT "freeze_stations_dates_format" CHECK ("freeze_stations"."last_spring_32f" ~ '^[0-1][0-9]-[0-3][0-9]$' and "freeze_stations"."first_fall_32f" ~ '^[0-1][0-9]-[0-3][0-9]$'),
	CONSTRAINT "freeze_stations_dates_or_frost_free" CHECK (("freeze_stations"."frost_free" and "freeze_stations"."last_spring_32f" is null and "freeze_stations"."first_fall_32f" is null)
        or (not "freeze_stations"."frost_free" and "freeze_stations"."last_spring_32f" is not null and "freeze_stations"."first_fall_32f" is not null))
);
--> statement-breakpoint
CREATE TABLE "zip_locations" (
	"zip" char(5) PRIMARY KEY NOT NULL,
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	CONSTRAINT "zip_locations_zip_digits" CHECK ("zip_locations"."zip" ~ '^[0-9]{5}$'),
	CONSTRAINT "zip_locations_lat" CHECK ("zip_locations"."latitude" between -90 and 90),
	CONSTRAINT "zip_locations_lon" CHECK ("zip_locations"."longitude" between -180 and 180)
);
--> statement-breakpoint
CREATE TABLE "zip_zones" (
	"zip" char(5) PRIMARY KEY NOT NULL,
	"zone" text NOT NULL,
	"temp_low_f" smallint NOT NULL,
	"temp_high_f" smallint NOT NULL,
	CONSTRAINT "zip_zones_zip_digits" CHECK ("zip_zones"."zip" ~ '^[0-9]{5}$'),
	CONSTRAINT "zip_zones_zone_label" CHECK ("zip_zones"."zone" ~ '^(1[0-3]|[1-9])[ab]$'),
	CONSTRAINT "zip_zones_range_5f" CHECK ("zip_zones"."temp_high_f" - "zip_zones"."temp_low_f" = 5)
);
--> statement-breakpoint
CREATE INDEX "freeze_stations_lat_idx" ON "freeze_stations" USING btree ("latitude");--> statement-breakpoint
CREATE INDEX "zip_locations_lat_idx" ON "zip_locations" USING btree ("latitude");