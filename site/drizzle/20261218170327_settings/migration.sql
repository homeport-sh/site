CREATE TABLE "settings" (
	"id" text PRIMARY KEY DEFAULT 'site',
	"name" text DEFAULT '' NOT NULL,
	"logo" text DEFAULT '' NOT NULL,
	"favicon" text DEFAULT '' NOT NULL,
	"share_image" text DEFAULT '' NOT NULL,
	"accent" text DEFAULT '' NOT NULL,
	"font" text DEFAULT 'default' NOT NULL,
	"radius" text DEFAULT 'default' NOT NULL,
	"scheme" text DEFAULT 'system' NOT NULL,
	"css" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settings_one_row" CHECK ("id" = 'site')
);
--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "share_image" text DEFAULT '' NOT NULL;