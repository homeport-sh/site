CREATE TABLE "deleted_pages" (
	"id" uuid PRIMARY KEY,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"page" jsonb NOT NULL,
	"waiting" jsonb,
	"versions" jsonb NOT NULL,
	"by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "deleted_pages_when" ON "deleted_pages" ("created_at");