CREATE TABLE "import_items" (
	"import_id" uuid,
	"kind" text,
	"number" integer,
	"link" text NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"state" text DEFAULT 'waiting' NOT NULL,
	"page_id" uuid,
	"notes" jsonb DEFAULT '[]' NOT NULL,
	CONSTRAINT "import_items_pkey" PRIMARY KEY("import_id","kind","number")
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"home" text NOT NULL UNIQUE,
	"name" text NOT NULL,
	"root" text NOT NULL,
	"listing" jsonb NOT NULL,
	"state" text DEFAULT 'running' NOT NULL,
	"problem" text DEFAULT '' NOT NULL,
	"offered" boolean DEFAULT false NOT NULL,
	"by" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "images" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "images" ADD CONSTRAINT "images_source_key" UNIQUE("source");--> statement-breakpoint
CREATE INDEX "import_items_state" ON "import_items" ("import_id","state");--> statement-breakpoint
CREATE UNIQUE INDEX "imports_one_running" ON "imports" ("state") WHERE "state" = 'running';--> statement-breakpoint
ALTER TABLE "import_items" ADD CONSTRAINT "import_items_import_id_imports_id_fkey" FOREIGN KEY ("import_id") REFERENCES "imports"("id") ON DELETE CASCADE;