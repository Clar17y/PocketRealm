-- Whoever leaves the zone can't decide any more. The scene counts as never met, so chance can bring it again. This is a
-- trigger because players move in many ways, and because every server on this database has to keep to it. It runs with the
-- rights of its owner: a server that doesn't know road scenes may have none to their tables, but moves players too.
-- It names the schema, or a role could put a table of its own in the place of this one and act as the owner.
CREATE FUNCTION "leave_road_scene"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM "public"."player_road_scenes" WHERE "player_id" = NEW."id" AND "choice" IS NULL;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "leave_road_scene" AFTER UPDATE OF "current_zone_id" ON "players"
  FOR EACH ROW WHEN (OLD."current_zone_id" IS DISTINCT FROM NEW."current_zone_id")
  EXECUTE FUNCTION "leave_road_scene"();
