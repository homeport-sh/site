ALTER TABLE "settings" ADD COLUMN "menu" jsonb DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "footer_text" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "footer_links" jsonb DEFAULT '[]' NOT NULL;