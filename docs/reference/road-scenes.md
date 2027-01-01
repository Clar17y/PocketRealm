# Road Scenes

A short scene at the end of an exploration or a journey that asks the player for a decision. Scenes are rows in the database. All servers show the same ones, and a new scene needs no new server, only a migration.

- **Tables:** `road_scenes` (the scenes), `player_road_scenes` (who met which scene and chose what), `player_zone_effects` (what a choice changes for some hours)
- **Server:** `services/roadSceneService.ts`, `utils/roadSceneSchema.ts`, `game-engine/src/exploration/roadScenes.ts`. The effects are part of `services/worldEventService.ts`
- **Website:** `hooks/useRoadScene.ts`, `components/RoadSceneWindow.tsx`, `lib/roadScenes.ts`
- **Routes:** `GET /road-scenes/current`, `POST /road-scenes/choose`, and `roadScene` in the answers of `POST /exploration/start` and `POST /zones/travel`

## Rules

1. An exploration or a stop of a journey brings a scene with the chance `1 - (1 - p) ^ turns`. `p` is `EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN` or `TRAVEL_SCENE_CHANCE_PER_TURN`. At 0 the server neither draws a random number nor reads a table.
2. There is none during the tutorial or after a knockout. A journey between two towns has none either.
3. A scene waits until the player has chosen or leaves the zone, whether by a journey, a scroll or a knockout. Until then there is no other one, and the next hit shows the same scene again. A scene that was left behind counts as never met, so chance can bring it again. The trigger `leave_road_scene` on `players` does this for all servers. After a journey into a town, the scene from the road waits until the player leaves the town.
4. The sequel of an earlier decision comes before everything else, once for each decision. Otherwise the server picks at random from the fitting scenes that the player has met least often.
5. Players see the price, the needed skill, all outcomes and their odds before they choose. The text of an outcome comes only afterwards.
6. The price is paid whatever happens, and the guild tax comes on top of the turns. A choice needs a player who can act: not recovering, not over-encumbered, not on an expedition.
7. Health that a scene takes never knocks a player out. At least 1 point is left.
8. An effect counts only for the player who chose, and only in the zone of the scene. It multiplies with world events and with the effects of other scenes. The same scene in the same zone replaces its earlier effect.

The server draws in this order: whether there is a scene, which one, later the outcome, the size and the monsters of a camp, the family and the loot of a cache. Rattle and Blood keep this order, so that recordings can compare the three.

## Writing a scene

Add a migration like `20270101190100_write_road_scenes`, with the scenes as JSON between two `$scenes$`:

```json
{
  "key": "injured_bandit",
  "title": "The Injured Bandit",
  "text": "An injured bandit lies at the roadside...",
  "place": "explore",
  "zones": ["Deep Forest", "Whispering Plains"],
  "options": [
    {
      "key": "rob",
      "label": "Take his purse",
      "cost": { "turns": 80 },
      "needs": { "skill": "melee", "level": 8 },
      "later": true,
      "outcomes": [
        { "chance": 60, "gold": 200, "text": "..." },
        {
          "chance": 40,
          "effect": { "title": "Word Gets Around", "type": "hp_up", "value": 0.25, "family": "Bandits", "hours": 24 },
          "text": "..."
        }
      ]
    },
    { "key": "leave", "label": "Walk on", "outcomes": [{ "chance": 100, "text": "..." }] }
  ]
}
```

| Field | Meaning |
|---|---|
| `place` | `explore` or `travel`. Both without it |
| `zones` | Names of the wild zones where it can happen, because every season has its own ids. All without it |
| `after_scene`, `after_option` | Only as the sequel of this decision. That option then needs `"later": true`, which tells players that somebody will remember it |
| `options` | At least two. One of them must have neither a price nor a needed skill, because the scene waits for a choice |
| `cost` | `gold`, `turns` |
| `outcomes` | Their `chance` adds up to 100. Each can bring `gold`, `turns`, `health` (share of the maximum, negative for a loss), `cache` (`true`: the loot of a hidden cache), `camp` (the family whose camp is found) and an `effect` |
| `effect.type` | As in world events, but not `drop_rate_up` and `drop_rate_down`: no server applies them |

`npm run test -w packages/database` checks that every family and resource lives in every zone of the scene, that camps have monsters for somebody who has just arrived, and that sequels and `later` fit together. A server leaves out a scene that it doesn't understand and logs a warning. So a new kind of outcome has to be live on all servers before the first scene uses it.

To change a scene, insert it again in a new migration with `ON CONFLICT ("key") DO UPDATE`. The checks look at the last version of each scene.

### What things are worth

An option should have a reason to take it and a reason not to. Three options are the most that fit on a phone. Values for a comparison, in gold:

| | Worth |
|---|---|
| 1 turn | 1 |
| The loot of a hidden cache | 250 |
| A camp | 300 |
| An effect for 24 hours, for somebody who stays in the zone | 150 to 300 |
| Health | Hardly anything, because a short rest brings it back |

Losing health is therefore no real risk. A risky option needs a price, or a bad outcome with a lasting effect.

## Switching it on

Both chances are 0 after the migrations. Every server of the database has to know road scenes before they go up, because a player can meet a scene on one server and then explore on another, where its effects would be missing.

```sql
UPDATE game_numbers SET value = 0.0002 WHERE key = 'EXPLORATION_CONSTANTS.SCENE_CHANCE_PER_TURN';
UPDATE game_numbers SET value = 0.0005 WHERE key = 'EXPLORATION_CONSTANTS.TRAVEL_SCENE_CHANCE_PER_TURN';
```

With these values an exploration of 500 turns brings a scene in 10% of all cases and one of 2,500 turns in 39%, a journey of 150 turns in 7%. Setting both back to 0 ends it at once. Scenes that wait then no longer show on the website, but effects last until their time is over.
