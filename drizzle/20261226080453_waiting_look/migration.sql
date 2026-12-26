CREATE TABLE "look_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"version" integer NOT NULL,
	"look" jsonb NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "look_waiting" (
	"id" text PRIMARY KEY DEFAULT 'site',
	"look" jsonb NOT NULL,
	"by" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "look_waiting_one_row" CHECK ("id" = 'site')
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;