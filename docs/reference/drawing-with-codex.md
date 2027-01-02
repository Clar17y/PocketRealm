# Drawing pictures with Codex

The monsters with their ten affixes, the raid equipment, the combat moves and the people of the road scenes were drawn by
Codex in January 2027. The scripts in `scripts/monster-art` write its orders and turn its drawings into the files of the game.

| Step | How |
| --- | --- |
| Write the orders | `python scripts/monster-art/texts.py OUT` (monsters), `moves.py orders OUT` (moves) or `scenes.py orders OUT` (road scenes). One text per sheet, and `runs.json` with two reference pictures for each. |
| Draw | One `codex exec` per text, see below. About 40 seconds for a sheet of four figures, 1254 x 1254 pixels. |
| Cut | `python scripts/monster-art/sprites.py SHEETS OUT [monster ...]`, `moves.py cut SHEETS OUT` or `scenes.py cut SHEETS OUT`. Needs numpy and Pillow. Prints what deserves a second look. |
| Look at every picture | See "What goes wrong". |
| Copy | Into `apps/web/public/assets`. `apps/web/src/lib/assets.test.ts` names every picture that is missing. |

## What a picture of the game looks like

- 64 x 64 art pixels, saved twice as large (128 x 128) as lossless WebP, transparent, with up to 24 colours of its own.
  The four raid bosses have 128 x 128 art pixels.
- A black outline one pixel wide, light from the top left, strong contrast.
- Monsters look to the left, towards the hero, and have their feet three art pixels above the lower edge.
- `monsters/monster_<name>-pixelated-128.webp` is the ordinary monster, `monsters/<affix>/monster_<name>-...` the same one
  with an affix. Affixes have folders because `goblin_shaman` is also a monster of its own.
- `moves/move_<id>-pixelated-128.webp` is the picture of a combat move. A tile shows it at 36 pixels, so it is one large shape.
  Light, Normal and Heavy Attack also have one with `_bow` and one with `_staff` after the id. These six are drawn by
  `python scripts/monster-art/basic_attacks.py OUT`, without Codex.

## Drawing

```
codex exec --ignore-user-config --skip-git-repo-check --sandbox read-only -C EMPTY_FOLDER -m gpt-6-luna -c model_reasoning_effort="low" -c "developer_instructions=In this run call the image generation tool exactly once. As its prompt use the text of the user word for word, without the first sentence about imagegen and stopping, and change or add nothing. Pass BOTH attached pictures to the tool as references: set referenced_image_paths to the two local file paths shown with the attached images, in the same order. Then stop. No second try. Do not inspect, judge, edit, copy or repeat the picture, and run no other command." -i FIRST.png -i SECOND.png --json < ORDER.txt
```

It prints a `thread_id`, and the picture is then in `~/.codex/generated_images/<thread_id>/`. Without `OPENAI_API_KEY` and
`CODEX_API_KEY` in the environment Codex uses the plan it is signed in with. 500 sheets cost four percent of a week.

Codex only draws in the right style if it gets real pictures as references: without them its pixels are half as large.
The first reference is the creature itself, cut out of its first sheet, so that all affixes keep one face and one set of
colours. The second one is a finished picture that shows the style.

Four figures on a sheet are best. Six or more become too coarse, a single one too fine. Each sheet has a flat magenta
background, because no monster has that colour.

A new monster needs a line in `MONSTERS` of `texts.py`: its kind of body, what it looks like, and what an affix looks like
where the general text does not fit. Only mention body parts that it has: a harpy has no hands, and a naga no legs. Describe
a small creature as an animal or a plant, "as big as a cat", never as a child.

## Monsters that look like people

The first set had one bandit in many clothes: he was the style picture of every human, and all humanoids shared ten affix
texts, so every swift one wore a scarf and held two knives. Since then:

- The style pictures are a wolf and a mushroom. Codex copies the face, the pose and the weapon of any person it sees.
- Each has an idea of its own for each affix, in `people.py`. Only the colours of an affix are the same for all, because
  players tell the affixes by them: grey iron is tough, bright blue is swift, violet with bright green is venomous.
- The line in `MONSTERS` names a build, an age, a headgear, a weapon and one strong colour that no other has.
- Their sheets b, c and d (`PEOPLE_SHEETS`) show four variants without the word "same", so that they get other poses. The
  last two figures of sheet d are second tries. To take one, name it in `BETTER` of `sprites.py`.
- "Small and thin" gives a child. A weak one is "a haggard grown man of about fifty", with stubble or a lined face.
- Leave out what belongs to a real people or faith. A mage who hovers became a yogi with a turban and a third eye. A pale
  goblin with a long nose and a sack of gems comes close to a hateful caricature, so goblins stay green. `GREENER` in
  `sprites.py` does that for the Gem Hunter, who got human skin on three sheets.
- After cutting, lay all figures with one affix side by side. Two with the same outline are one too many.
- 19 of the 38 kept their first sheet a. Its lower half shows the weak and the frail one of the first set, not second tries.
- `mobFlavorText.ts` describes clothes and weapons. A new look needs a new text there, and a migration for the live rows.

## People and things of the road scenes

`scenes.py` has all of them: a sheet shows one figure in four poses, two figures in two poses each, or up to sixteen things.
They are saved in their real size, one pixel for each art pixel, because the website draws them on a canvas. 36 sheets
took seven minutes and one percent of a week. What they taught:

- Say what a face looks like: "a small round nose", "no beard". Left to itself, Codex gave the gravedigger and the man with
  the three cups a hooked nose and a long dark beard, and one of them a purse. That is what hateful caricatures of old look
  like, so both were drawn again.
- All states of a thing belong on one sheet: a kettle on its tripod and the empty tripod, the four flames of a fire.
- Name nothing that you don't want to see. "As if he leaned against a tree" brought the tree.
- Somebody of less than 40 art pixels loses their face. The hero has 58, so a boy may be a little too tall.
- Things are drawn as if seen from higher up than the stage is. `FLAT` makes them lower.
- Look at them on the stage and not only on the sheet. Most mistakes were there: who stands in front, how high a hand
  reaches, and boards without room for their words.

## What goes wrong

- Magenta shines through everything that is see-through. So ghosts are opaque too, in pale blue.
- Speed lines look like rubbish in a sprite. The texts forbid them, but a swift figure sometimes has one anyway.
- Poison, violet cloth and smoke are close to the background. `sprites.py` takes away pure magenta, and mixtures with it
  only right beside it.
- "Long white hair or beard" gave queens, witches and harpies a beard. They have a text of their own, `OLD_WOMAN`.
- Belts, shields and painted signs: look for anything that resembles a swastika or another sign of hate, also in the small
  sprite, and have it drawn again. It happened with a belt buckle, a rune and a cross in a circle. Order "spirals and dots",
  never "signs" or "runes".
- Shrinking a drawing in the ordinary way costs the eyes and teeth. `sprites.py` lays the lines between the art pixels on
  the edges of the drawing's colours, and gives rare colours more say.
