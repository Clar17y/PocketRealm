# Road Scenes

A short scene at the end of an exploration or a journey that asks the player for a decision. Scenes are rows in the database. All servers show the same ones, and a new scene needs no new server, only a migration.

- **Tables:** `road_scenes` (the scenes), `player_road_scenes` (who met which scene and chose what), `player_zone_effects` (what a choice changes for some hours)
- **Server:** `services/roadSceneService.ts`, `utils/roadSceneSchema.ts`, `game-engine/src/exploration/roadScenes.ts`. The effects are part of `services/worldEventService.ts`
- **Website:** `hooks/useRoadScene.ts`, `components/RoadSceneWindow.tsx`, `lib/roadScenes.ts`, and the small stage in `components/roadScenes`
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

The scene also needs a staging, see "How a scene moves". Without one its window shows only the picture of the zone.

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

## How a scene moves

The window shows every scene on a small stage: the hero walks up in the player's gear, somebody says something, and after the choice the stage plays what came of it before the window tells it. All of it is drawn by code on one canvas of 223 x 102 art pixels, in `apps/web/src/components/roadScenes`. The servers know nothing about it. Players can choose from the first moment on and skip the rest. Nothing moves for those whose device asks for less motion.

| File | What it does |
|---|---|
| `stagings/*.ts` | All scenes by their key: who is there, the opening, and the ends of each option |
| `acts.ts` | What people and things do: `walk`, `say`, `hold`, `reachFor`, `mount`, `leap`, `burning`, `label`... Pieces of fight animations work here too (`effect`) |
| `signs.ts` | What a choice brings: `coins`, `timeWon`, `hurt`, `heal`, `treasure`, `camp`, `omen` |
| `pictures.constants.ts` | The people, animals and things that were drawn for the scenes, with their poses |
| `heroPictures.ts` | Puts the hero together from the strips of the gear, and lets the legs walk, sit and ride |
| `zoneLooks.constants.ts` | Ground, water and air of each zone |
| `play.ts`, `drawStage.ts`, `RoadSceneStage.tsx` | The clock, the drawing, and the canvas in the window |

### A staging

```ts
export const nest: Staging = {
  cast: { hero: hero(), rock: thing('nest_rock', 160), harpy: being('Harpy', RIGHT, { y: 60 }) },
  opening: inTurn(enter(), say(HERO, 'EGGS?')),
  ends: {
    climb: {
      gold: inTurn(walk(HERO, 150, 900), coins('rock')),
      hurt: inTurn(walk(HERO, 150, 900), move('harpy', { x: 170 }, 500), hurt(), omen('Harpy')),
    },
    around: goOn(),
  },
};
```

- `cast` says where everybody is at first. People who don't appear before an option is chosen wait outside, at `LEFT` or `RIGHT`. A picture is one of `SCENE_PICTURES` or `PAINTED`, a monster by its name, or `resource:Iron Ore`.
- `opening` ends where the text of the scene begins, after five seconds at most.
- `ends` has one act for an option with one outcome. An option with several has one for each, under a kind that tells it from the others. The first of `hurt`, `healed`, `gold`, `turns`, `cache`, `camp`, `effect` and `nothing` that fits the outcome and has an act is played. It lasts eight seconds at most.
- An act is a function of the time. For each frame the stage is built anew and every act runs from its beginning. So an act starts from where everybody is at that moment, and nothing has to be put back.
- Everything that a result brings needs its sign. The signs take their numbers from the result, so a staging never names one.
- Words are in capital letters and short, because the window tells the story. A `/` begins a new line.

`stagings.test.ts` plays the opening and every end of every scene in the migrations. It fails if a scene or an option has no staging, if a sign, a picture or a pose is missing, or if something takes too long. Whether a scene looks right, only you can see. This lets one wait for a local character after the next reload of the website:

```sql
INSERT INTO player_road_scenes (player_id, scene_key, zone_id) SELECT id, 'nest', current_zone_id FROM players WHERE username = 'Ragnar';
```

### New people and things

`scripts/monster-art/scenes.py` writes the orders for Codex and cuts its drawings, see `drawing-with-codex.md`. They are in `public/assets/scenes`, one file for each with its poses side by side, in their real size. Everybody stands on the lower edge, in the middle of their frame, and looks to the left. Letters are never drawn, because `label` writes them. A plank and a pea are painted by code in `paintedPictures.ts`.

## How often, and how to switch it off

With the chances from the migrations an exploration of 500 turns brings a scene in 10% of all cases and one of 2,500 turns in 39%, a journey of 150 turns in 7%. This switches the scenes off within ten seconds:

```sql
UPDATE game_numbers SET value = 0 WHERE key LIKE 'EXPLORATION_CONSTANTS.%SCENE_CHANCE_PER_TURN';
```

Scenes that wait then no longer show on the website, but effects last until their time is over. Every server on the database has to know road scenes while the chances are above 0, because a player can meet a scene on one server and then explore on another, where its effects would be missing.
