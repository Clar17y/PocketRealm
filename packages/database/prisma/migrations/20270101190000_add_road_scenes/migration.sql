-- Short scenes at the end of an exploration or a journey, in which the player has to decide something.
-- Every server on this database reads them from here. How to write one: docs/reference/road-scenes.md
CREATE TABLE "road_scenes" (
  "key" VARCHAR(48) NOT NULL,
  "title" VARCHAR(96) NOT NULL,
  "text" TEXT NOT NULL,
  "place" VARCHAR(16),
  "zones" JSONB NOT NULL DEFAULT '[]',
  "after_scene" VARCHAR(48),
  "after_option" VARCHAR(32),
  "options" JSONB NOT NULL,

  CONSTRAINT "road_scenes_pkey" PRIMARY KEY ("key")
);

-- The scenes that a player has met. One without a choice waits for it.
CREATE TABLE "player_road_scenes" (
  "player_id" TEXT NOT NULL,
  "scene_key" VARCHAR(48) NOT NULL,
  "zone_id" TEXT NOT NULL,
  "times" INTEGER NOT NULL DEFAULT 1,
  "met_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "choice" VARCHAR(32),
  "chosen_at" TIMESTAMP(3),

  CONSTRAINT "player_road_scenes_pkey" PRIMARY KEY ("player_id", "scene_key"),
  CONSTRAINT "player_road_scenes_player_id_fkey" FOREIGN KEY ("player_id")
    REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "player_road_scenes_scene_key_fkey" FOREIGN KEY ("scene_key")
    REFERENCES "road_scenes"("key") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "player_road_scenes_zone_id_fkey" FOREIGN KEY ("zone_id")
    REFERENCES "zones"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- What a choice changes in a zone for some hours, only for this player. Servers add these rows to the world events of the
-- zone. They are not in "world_events", because a server that doesn't know them yet would apply them to everybody.
CREATE TABLE "player_zone_effects" (
  "player_id" TEXT NOT NULL,
  "zone_id" TEXT NOT NULL,
  "source" VARCHAR(48) NOT NULL,
  "title" VARCHAR(128) NOT NULL,
  "description" TEXT NOT NULL,
  "effect_type" VARCHAR(32) NOT NULL,
  "effect_value" DOUBLE PRECISION NOT NULL,
  "target_family" TEXT,
  "target_resource" VARCHAR(64),
  "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "player_zone_effects_pkey" PRIMARY KEY ("player_id", "zone_id", "source"),
  CONSTRAINT "player_zone_effects_player_id_fkey" FOREIGN KEY ("player_id")
    REFERENCES "players"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "player_zone_effects_zone_id_fkey" FOREIGN KEY ("zone_id")
    REFERENCES "zones"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- At 0 nobody meets a scene, and no server draws a random number for it.
INSERT INTO "game_numbers" ("key", "value", "lowest", "highest", "whole", "note")
VALUES
  ('EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN', 0, 0, 0.01, false,
    'Chance on each turn of exploring that the exploration ends with a road scene. At 0 there are none'),
  ('EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN', 0, 0, 0.01, false,
    'The same for each turn of a journey that costs turns')
ON CONFLICT ("key") DO NOTHING;
