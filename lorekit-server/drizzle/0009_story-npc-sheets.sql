CREATE TABLE IF NOT EXISTS app.story_npc_sheets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 story_id uuid NOT NULL REFERENCES app.stories(id) ON DELETE CASCADE,
 creator uuid NOT NULL REFERENCES app.users(id),
 version integer NOT NULL DEFAULT 1,
 editors jsonb NOT NULL DEFAULT '[]',
 data jsonb NOT NULL,
 UNIQUE(story_id,id)
);
--> statement-breakpoint
ALTER TABLE app.story_speakers ADD COLUMN IF NOT EXISTS npc_id uuid;
--> statement-breakpoint
-- Global speakers could carry different state in every scene. Keep the
-- original revision for historical messages and materialize each presence.
DO $migration$
DECLARE
  original record;
  target record;
  presence uuid;
BEGIN
  FOR original IN
    SELECT s.*,r.name,r.color,r.portrait_asset_id,r.mechanics
    FROM app.story_speakers s
    JOIN app.story_speaker_revisions r ON r.speaker_id=s.id AND r.number=s.revision
    WHERE s.kind='npc' AND s.scene_id IS NULL AND s.npc_id IS NULL AND s.removed_at IS NULL
      AND EXISTS (SELECT 1 FROM app.story_npc_states st WHERE st.speaker_id=s.id)
  LOOP
    FOR target IN SELECT id FROM app.story_scenes WHERE story_id=original.story_id LOOP
      INSERT INTO app.story_speakers(story_id,scene_id,kind,publisher_user_id)
        VALUES(original.story_id,target.id,'npc',original.publisher_user_id) RETURNING id INTO presence;
      INSERT INTO app.story_speaker_revisions(story_id,speaker_id,number,name,color,portrait_asset_id,mechanics)
        VALUES(original.story_id,presence,1,original.name,original.color,original.portrait_asset_id,original.mechanics);
      INSERT INTO app.story_npc_states(story_id,scene_id,speaker_id,state)
        SELECT story_id,scene_id,presence,state FROM app.story_npc_states
        WHERE speaker_id=original.id AND scene_id=target.id;
    END LOOP;
    UPDATE app.story_speakers SET removed_at=now() WHERE id=original.id;
  END LOOP;
END $migration$;
--> statement-breakpoint
INSERT INTO app.story_npc_sheets(id,story_id,creator,data)
SELECT s.id,s.story_id,s.publisher_user_id,
 jsonb_build_object(
 'name',r.name,'portraitAssetId',r.portrait_asset_id,
 'definition',r.mechanics->'definition',
 'current',st.state->'current','resistance',st.state->'resistancePoints',
 'legacyResistances',st.state->'resistances',
 'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'name',c,'kind','Condição','description','','quantity',1,'maximum',null))
 FROM jsonb_array_elements_text(st.state->'conditions') c),'[]'::jsonb))
FROM app.story_speakers s
JOIN app.story_speaker_revisions r ON r.speaker_id=s.id AND r.number=s.revision
LEFT JOIN app.story_npc_states st ON st.speaker_id=s.id AND st.scene_id=s.scene_id
WHERE s.kind='npc' AND s.npc_id IS NULL AND s.publisher_user_id IS NOT NULL AND s.removed_at IS NULL
ON CONFLICT DO NOTHING;
--> statement-breakpoint
UPDATE app.story_speakers s SET npc_id=s.id
WHERE s.kind='npc' AND s.npc_id IS NULL AND EXISTS (SELECT 1 FROM app.story_npc_sheets n WHERE n.id=s.id AND n.story_id=s.story_id);
--> statement-breakpoint
DO $$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conname='story_speaker_npc_scope') THEN
 ALTER TABLE app.story_speakers ADD CONSTRAINT story_speaker_npc_scope FOREIGN KEY(story_id,npc_id) REFERENCES app.story_npc_sheets(story_id,id);
 END IF;
END $$;
--> statement-breakpoint
-- Old idempotency responses embedded a complete revision, including the private definition.
UPDATE app.story_operations
SET result = result #- '{speaker,mechanics}' #- '{revision,mechanics}'
WHERE result #>> '{speaker,mechanics,kind}' = 'npc' OR result #>> '{revision,mechanics,kind}' = 'npc';
--> statement-breakpoint
UPDATE app.story_operations SET result = '{"migrated":true}'::jsonb WHERE result ? 'speakerId' AND result ? 'conditions' AND result ? 'current';
