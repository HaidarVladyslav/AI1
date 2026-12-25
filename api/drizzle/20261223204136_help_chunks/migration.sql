CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TABLE "help_chunks" (
	"id" text PRIMARY KEY,
	"file" text NOT NULL,
	"doc" text NOT NULL,
	"text" text NOT NULL,
	"content_hash" text NOT NULL,
	"embedding" vector(384) NOT NULL
);
