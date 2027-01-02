# Fight Animations

What every attack looks like on the fight stage: arrows, magic bolts, traces of blades, bites, spells. All of it is drawn by code in `apps/web/src/components/combat`, in pixels as large as those of the hero. There are no picture files for it, because an arrow has to fly from where the archer stands to whatever monster the player has picked. The servers know nothing about it: the website reads who did what from the combat log.

| File | What it does |
|---|---|
| `fightStageUtils.ts` | Turns one line of a log, or one round in a room, into moves (`beatOf...`), and decides when each begins and lands (`timeBeat`) |
| `animations/looks.ts` | Picks the look of a move: by weapon for players, by words in the names for monsters and effects |
| `animations/moveLooks.ts`, `monsterLooks.ts`, `effectLooks.ts` | The looks |
| `animations/parts.ts`, `sprites.constants.ts` | The building blocks: `shot`, `swing`, `jaws`, `cloud`, `rings`... and small pictures such as the arrow |
| `figureMotion.ts` | What the bodies do: run up, step back, raise the staff, stagger, step aside |
| `stageShow.ts`, `StageEffects.tsx` | Where everybody stands, and the canvas over the stage |

## A look

```ts
ice_lance: {
  stance: 'cast',
  landsMs: 300,
  parts: [
    [0, 140, glow(ice, 6)],
    [120, 300, shot(orb(ice, 4))],
    [300, 560, burst(ice, 14)],
  ],
},
```

- `stance` is what the body does: `charge` runs up to the target, `aim` holds the bow out, `cast` raises the staff, `stay` keeps still.
- `landsMs` is the moment of the blow. The number rises, the health bar falls and the effects change only then.
- Each part has its time in milliseconds. The first one is the rearmost. After the last one nothing may be left.

## A new move, monster or weapon

- **Move of a player:** add it to `moveLooks.ts` under its id. `looks.test.ts` fails as long as it looks like an ordinary attack. It also needs a picture, see `drawing-with-codex.md`.
- **Monster:** its ordinary attacks follow from a word in its name (`PHYSICAL`, `MAGICAL`), its spells from a word in the name of the spell (`SPELLS`, or `BOONS` if it helps itself). Without a fitting word it claws or throws an arcane bolt.
- **Weapon:** `weaponKind` in `moveLooks.ts` knows it by its name. The test compares that with the skill that the item needs.

## Rules

- A blow lands within 450 ms, only Meteor Strike takes longer. A round has 1200 ms (`ROUND_MS`), and up to five monsters answer in it. All of them land when the player is back in place and before the round ends, so after a slow attack they begin earlier and follow each other faster. A line of a single fight has 800.
- At most three flashes a second, because more can trigger seizures. So nothing flashes when a player has chosen a high speed.
- Nothing moves for players whose device asks for less motion. They see the picture of the move, the numbers and the bars.
- An animation that the browser refuses takes the whole fight off the screen. `figureMotion.test.ts` checks that none is.
