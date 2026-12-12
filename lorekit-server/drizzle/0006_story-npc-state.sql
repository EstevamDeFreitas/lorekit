CREATE TABLE "app"."story_npc_states" (
	"story_id" uuid NOT NULL,
	"scene_id" uuid NOT NULL,
	"speaker_id" uuid NOT NULL,
	"state" jsonb NOT NULL,
	CONSTRAINT "story_npc_states_story_id_scene_id_speaker_id_pk" PRIMARY KEY("story_id","scene_id","speaker_id")
);
--> statement-breakpoint
ALTER TABLE "app"."story_npc_states" ADD CONSTRAINT "story_npc_states_story_id_stories_id_fk" FOREIGN KEY ("story_id") REFERENCES "app"."stories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."story_npc_states" ADD CONSTRAINT "story_npc_states_story_id_scene_id_story_scenes_story_id_id_fk" FOREIGN KEY ("story_id","scene_id") REFERENCES "app"."story_scenes"("story_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."story_npc_states" ADD CONSTRAINT "story_npc_states_story_id_speaker_id_story_speakers_story_id_id_fk" FOREIGN KEY ("story_id","speaker_id") REFERENCES "app"."story_speakers"("story_id","id") ON DELETE cascade ON UPDATE no action;