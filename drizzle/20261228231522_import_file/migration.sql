ALTER TABLE "import_items" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "import_items" ADD COLUMN "old" jsonb;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "menu" jsonb;