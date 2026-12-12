ALTER TABLE "app"."stories" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "app"."stories" ADD COLUMN "sidebar_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."story_messages" ADD COLUMN "sheet_field" jsonb;--> statement-breakpoint
ALTER TABLE "app"."story_scenes" ADD COLUMN "color" text;