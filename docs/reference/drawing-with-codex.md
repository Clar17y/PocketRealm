# Drawing pictures with Codex

The monsters with their ten affixes, the raid equipment and the combat moves were drawn by Codex in January 2027. The
scripts in `scripts/monster-art` write its orders and turn its drawings into the files of the game.

| Step | How |
| --- | --- |
| Write the orders | `python scripts/monster-art/texts.py OUT` (monsters) or `moves.py orders OUT` (moves). One text per sheet, and `runs.json` with two reference pictures for each. |
| Draw | One `codex exec` per text, see below. About 40 seconds for a sheet of four figures, 1254 x 1254 pixels. |
| Cut | `python scripts/monster-art/sprites.py SHEETS OUT [monster ...]` or `moves.py cut SHEETS OUT`. Needs numpy and Pillow. Prints what deserves a second look. |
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

## Drawing

Codex only draws in the right style if it gets real pictures as references: without them its pixels are half as large.
The first reference is the creature itself, cut out of its first sheet, so that all affixes keep one face and one set of
colours. The second one is a finished picture that shows the style.

Four figures on a sheet are best. Six or more become too coarse, a single one too fine. Each sheet has a flat magenta
background, because no monster has that colour.

A new monster needs a line in `MONSTERS` of `texts.py`: its kind of body, what it looks like, and what an affix looks like
where the general text does not fit. Only mention body parts that it has: a harpy has no hands, and a naga no legs. Describe
a small creature as an animal or a plant, "as big as a cat", never as a child.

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
