"""The people, animals and things of the road scenes: the drawing orders, and the way from the sheets to the game.

    python scripts/monster-art/scenes.py orders OUT         writes OUT/<sheet>.txt and OUT/runs.json
    python scripts/monster-art/scenes.py cut SHEETS OUT     cuts SHEETS/<sheet>.webp into OUT/scene_<name>.webp

Somebody has a sheet with four poses, which become one picture with four frames side by side. The website draws them on
a canvas, so they are saved in their real size: one pixel of the file is one art pixel. Monsters that appear in a scene
keep the pictures that they have already.
"""
import json
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

# The name in the game, the height in art pixels (the hero has 58) and in which pose, what they look like, four poses
SOMEBODY = [
    ('errand_boy', 44, 3, 'a lanky errand boy of about fourteen with tousled straw-blond hair, freckles, a patched green waistcoat over a white shirt, brown knee breeches and a canvas bag across his chest', [
        'running to the left at full speed, the front leg stretched far forward',
        'running to the left, the next step: both knees close together under the body, one foot lifted behind him',
        'bent forward with both hands on his knees, out of breath, mouth open',
        'standing upright and smiling, one arm stretched out to the left with a small full leather purse on the open hand',
    ]),
    ('hurt_bandit', 56, 3, 'a lean bandit with black stubble, a dark red headband, a sleeveless brown leather jerkin, grey trousers and an empty scabbard at his belt', [
        'sitting on the ground, leaning back on one hand, the other hand pressed on the thigh of his stretched-out leg, where the trousers are torn, teeth clenched',
        'sitting in the same way, but with a thick clean white bandage around that thigh, eyebrows raised in surprise, scratching his head',
        'walking to the left with a limp, leaning on a forked stick, a thick white bandage around one thigh',
        'standing at ease with crossed ankles, his back leaning a little to the right, with nothing behind him, a thick white bandage around one thigh, whittling a small piece of wood with a short knife',
    ]),
    ('sage_woman', 46, 1, 'a short sturdy old peasant woman with a wrinkled brown face, a red kerchief over white hair, a blue dress and a cream-coloured apron', [
        'bending far forward to the left and picking a green herb from the ground',
        'standing upright, one fist on her hip, pointing sternly to the left with the other hand',
        'walking to the left with a quick step, swinging her arms',
        'grinning with full cheeks, holding out a green leaf to the left on her flat hand',
    ]),
    ('sword_boy', 41, 3, 'a small cheeky boy with messy brown hair, a dented cooking pot on his head as a helmet, a grey blanket as a cape, a brown shirt, long trousers, and a toy sword made of two wooden slats', [
        'standing with his legs apart, the wooden toy sword raised proudly above his head',
        'very excited, pointing far to the right with his whole arm, while he looks to the left',
        'marching to the left with a big step, the toy sword on his shoulder',
        'sulking: arms crossed in front of his chest, the toy sword stuck in his belt, looking at the ground',
    ]),
    ('carter', 56, 0, 'a stout farmer with a straw hat, a bushy brown beard, a green smock with rolled-up sleeves and muddy boots', [
        'walking to the left with a long relaxed step',
        'furious, with a thick wooden cudgel raised high above his head in both hands',
        'hitting down to the left with the cudgel, body stretched forward',
        'friendly and relieved, the straw hat lifted in one hand, the other hand held out to the left with a few gold coins on it',
    ]),
    ('courier', 74, 0, 'a wiry woman of about forty with a short black braid, a weathered face, a long dark red riding coat closed up to the neck and a leather satchel, riding on a dark brown horse with a black mane', [
        'the horse stands still, seen from the side, and the rider sits upright with one hand raised in greeting',
        'at full gallop to the left, the legs of the horse stretched far apart, the rider bent forward',
        'at full gallop to the left, the next stride: the legs of the horse gathered under its body',
        'the horse stands still, and the rider holds out a small purse to the left with a sour face',
    ]),
    ('horse', 62, 0, 'a sturdy light brown farm horse with a white blaze, a cream-coloured mane and tail and a simple leather saddle, without a rider', [
        'standing still, seen from the side, looking to the left',
        'standing in the same way, but with its head turned to the viewer and a reproachful look',
        'at full gallop to the left, legs stretched far apart',
        'at full gallop to the left, the next stride: legs gathered under its body',
    ]),
    ('ferryman', 64, 0, 'a very tall thin ferryman in a long ragged grey-green robe with a deep hood, inside the hood only darkness and two small pale lights as eyes, bony hands, and a long wooden pole', [
        'standing upright, both hands on the pole beside him',
        'leaning forward and pushing the pole down to the right, as if he moved a boat',
        'one bony hand held out to the left with its palm up, asking for coins, the pole in the other hand',
        'pointing to the left with one long outstretched arm, the pole in the other hand',
    ]),
    ('gravedigger', 54, 3, 'a stout gravedigger of about fifty with a broad friendly face, red cheeks, a small round nose, no beard, short white hair under a flat brown cap, a muddy grey-green jacket, brown trousers and high boots', [
        'bored, leaning with both arms on the handle of his upright spade',
        'without the spade, a hammer raised high above his head in one hand',
        'without the spade, bent down to the left and hitting with the hammer',
        'puzzled, his cap lifted in one hand while he scratches his head with the other one, the spade stuck in the ground beside him',
    ]),
    ('cup_player', 46, 0, 'a cheerful young swindler with a broad freckled face, a small button nose, short light brown hair, no beard, a green cap with a red feather, a waistcoat with blue and white stripes and wide white sleeves, sitting on a low stool', [
        'both hands stretched out to the left at the height of his belt with the palms down, as if he moved something on a table',
        'leaning back, both hands up with open palms, grinning broadly',
        'shocked, mouth wide open, both hands on his cheeks',
        'grumpy, looking away, holding out a small purse to the left with two fingers',
    ]),
    ('rowan', 44, 0, 'a weathered forager of about fifty with sun-darkened skin, a short grey-brown beard, a moss-green cloak with its hood down, a leather vest and a bag full of plants at his hip, kneeling on one knee', [
        'holding out a handful of dark shiny berries to the left on his open hand',
        'writing with a pencil stub into a tiny notebook, without a smile',
        'explaining something, with one finger raised',
        'chewing with one full cheek, looking at the viewer',
    ]),
    ('singer', 60, 2, 'a big round man with a curled black moustache, a bright red velvet coat with golden buttons, a large white ruff collar, white stockings and buckled shoes', [
        'singing with all his might: chest out, mouth wide open, eyes closed, both arms spread wide',
        'singing on: one hand on his heart, the other one stretched up to the left, mouth round and open',
        'listening with a tilted head and one hand behind his ear, mouth closed, with a pained smile',
        'calling after somebody: both hands like a funnel at his mouth, leaning forward to the left',
    ]),
    ('fae_dealer', 54, 0, 'a slender grown-up fae woman with pale green skin, long pointed ears, short silver hair, grey moth wings and a high-necked dress of red autumn leaves, sitting on a thick gnarled root, which belongs to every picture', [
        'legs crossed, hands folded around her knee, smiling with too many small pointed teeth',
        'one open hand held out to the left, with a small heap of gold coins on it',
        'laughing with her head thrown back and both hands on her belly',
        'writing with a feather on a small sheet of paper, with a thin smile',
    ]),
    ('worn_golem', 62, 2, 'a bulky golem of grey stone and rusty iron plates with round yellow eyes', [
        'sitting on the ground, tired, both legs stretched out to the left, arms hanging down, with an empty wooden board on a string around its neck',
        'sitting in the same way with the same empty board, and lifting one thick finger as a greeting',
        'standing upright and happy, without the board, one arm bent to show its strength',
        'standing, leaning forward to the left with both fists raised and angry red eyes, without the board',
    ]),
    ('goblin_painter', 44, 1, 'a small green goblin with long pointed ears and a short flat nose, in a grey smock full of spots of paint and a floppy red beret', [
        'seen from behind at an angle, painting to the right with a long brush, its tongue between its teeth',
        'turned to the left, with a brush and a wooden palette in its hands, chin up, very proud',
        'shy, head lowered, dark green cheeks, both hands behind its back',
        'furious, jumping to the left and swinging a big brush like a club',
    ]),
    ('goblin_clerk', 42, 0, 'a small green goblin with long pointed ears and a short flat nose, big round spectacles, a high white collar and a black waistcoat', [
        'with a long sheet of paper in one hand and a large feather pen in the other, nodding very seriously',
        'holding out half a potato to the left like a stamp, with dark blue ink on its flat side',
        'in panic, both hands on its head, three sheets of paper in the air around it',
        'swinging a wooden club to the left, with a sheet of paper nailed onto the club',
    ]),
]

# Two people on a sheet, two poses each. The second pose has the height
PAIRS = [
    ('workers', {'miner': 54, 'woodcutter': 60}, [
        ('miner', 'a miner covered with grey dust, with a dented iron helmet, a short white beard and bulging pockets: both arms thrown up with joy'),
        ('miner', 'the same miner, holding out a big lump of gold to the left with both hands'),
        ('woodcutter', 'a tall woodcutter with a red beard, a blue checked shirt with rolled-up sleeves and brown trousers with braces: walking to the left with a long axe on his shoulder'),
        ('woodcutter', 'the same woodcutter, the axe standing on the ground beside him, holding out a small purse to the left'),
    ]),
    ('strangers', {'merchant': 54, 'traveller': 54}, [
        ('merchant', 'a plump merchant with a blue hat and an orange coat, tangled from head to foot in loose white threads of silk: arms spread wide for a hug, overjoyed'),
        ('merchant', 'the same merchant running to the left with high knees, white threads flying behind him'),
        ('traveller', 'a gaunt traveller with unkempt grey hair and a long brown coat full of patches, one foot in a boot and the other one bare: furious, swinging a single boot above his head'),
        ('traveller', 'the same traveller hitting down to the left with the boot in his hand'),
    ]),
]

# Columns and rows of the sheet, then the name and the larger side in art pixels of each thing, from left to right and from
# top to bottom. The same name again is the same thing in another state, and the first one has the size
THINGS = [
    ('carts', 2, 2, [
        ('cart', 84, 'an old wooden farm cart with two big spoked wheels, loaded with a heap of turnips that is half covered by a grey canvas sheet, seen from the side, standing straight, its two shafts pointing to the left'),
        ('cart', 84, 'the same cart, but tilted far over, because one of its wheels has come off and lies in front of it'),
        ('boat', 92, 'a long flat wooden boat, empty, seen from the side'),
        ('table', 92, 'a long wooden table laid for two, seen from the side, with plates, cups and a silver candlestick, an ordinary chair at its left end and a chair twice as large at its right end'),
    ]),
    ('roadside', 2, 2, [
        ('signpost', 62, 'a weathered wooden signpost with two empty boards shaped like arrows: a short grey one points to the left, and a long one points to the right, freshly painted white, with drops of paint running down'),
        ('shrine', 54, 'a small old stone shrine with a pointed roof, covered with moss, and in front of it a wide stone bowl full of water and gold coins'),
        ('oak', 62, 'a very old oak tree with a short thick trunk, big roots and a small dark green crown'),
        # Drawn once more on a sheet of its own, together with its pot and its spoon.
        (None, 54, 'a big round black iron kettle that hangs from a tripod of three crooked branches, full to the brim with bright green soup, with some firewood below it, but no fire'),
    ]),
    ('kettle', 2, 2, [
        ('kettle', 54, 'a big round black iron kettle that hangs from a tripod of three crooked branches, full to the brim with bright green soup, with some firewood below it, but no fire'),
        ('kettle', 54, 'the same tripod of three crooked branches with the same firewood below it, but the kettle is gone, and only its empty hook hangs down'),
        ('pot', 26, 'the same big round black iron kettle with its handle, full of bright green soup, alone, without the tripod'),
        ('spoon', 32, 'a very long wooden cooking spoon that stands upright, its bowl at the bottom'),
    ]),
    ('pitfalls', 2, 2, [
        ('slab', 40, 'a thick flat slab of grey stone that lies on the ground, seen from the side and a little from above'),
        ('frame', 74, 'a wooden support from a mine: two thick upright posts with a heavy crossbeam on top, like a door frame without a door'),
        ('pit', 60, 'a wide round pit in the ground, seen from the side and a little from above: very dark inside, with a low rim of brown earth'),
        ('rope', 40, 'a thick rope stretched between two short wooden posts at the height of a knee, seen from the side'),
    ]),
    ('fire', 2, 2, [
        ('fire', 30, 'one single campfire flame with a wide foot, yellow inside and orange outside, without wood, stones, sparks or smoke'),
        ('fire', 30, 'the same flame a moment later, bent a little to the left, its tip split in two'),
        ('fire', 30, 'the same flame a moment later, lower and wider, with three short tips'),
        ('fire', 30, 'the same flame a moment later, bent a little to the right, with one long tip'),
    ]),
    ('home', 2, 2, [
        ('cottage', 84, 'the front of a small old cottage with a low thatched roof, whitewashed walls, one window and a wide open wooden door with warm yellow light inside'),
        ('mother', 54, 'a young peasant woman with a brown plait, a green dress and a white apron, seen from the side and turned to the left, both arms spread wide, very relieved'),
        ('mother', 54, 'the same woman, turned to the left, holding out a small full leather purse on her open hand, smiling'),
        ('mother', 54, 'the same woman kneeling on the ground and pressing a small boy to her chest, who wears a dented cooking pot as a helmet and a grey cape and looks very annoyed'),
    ]),
    ('camp', 2, 2, [
        ('embers', 40, 'a burned-down campfire: a ring of stones with black logs and red embers, and a small iron pot that hangs over it from a bent stick'),
        ('blanket', 40, 'a crumpled grey and red blanket on the ground, and beside it one single brown boot, standing upright'),
        ('berry_bush', 50, 'a round dark green bush with many shiny blue-black berries'),
        ('crate', 46, 'a wide wooden crate with a flat top, seen from the front and a little from above'),
    ]),
    ('mine', 2, 2, [
        ('rockfall', 64, 'a collapsed tunnel: a high heap of grey-brown boulders with two broken wooden beams that stick out of it'),
        ('rockfall', 64, 'the same heap of boulders with the same beams, but with a dark hole in its middle, large enough for a man'),
        ('beam', 60, 'a thick fallen wooden beam that lies slanted across a few stones'),
        ('grave', 56, 'an open grave: a low heap of brown earth in front of a crooked grey tombstone without writing'),
    ]),
    ('ruins', 2, 2, [
        ('door', 62, 'a narrow stone doorway with a closed door, freshly painted in dark blue, with an empty white board on it'),
        ('door', 62, 'the same stone doorway, its door standing wide open, with warm yellow light inside'),
        ('serpent', 54, 'an old stone statue of a rearing serpent, grey-green, its wide open mouth full of gold coins'),
        ('serpent', 54, 'the same stone statue with its mouth closed and without gold'),
    ]),
    ('coffin', 2, 2, [
        ('coffin', 60, 'a closed plain wooden coffin that lies on the ground, seen from the side and a little from above'),
        ('coffin', 60, 'the same coffin, its lid lifted a little by four bony fingers'),
        ('coffin', 60, 'the same coffin, open: a friendly skeleton with a nightcap sits up in it and holds out a small wooden box to the left with both arms'),
        ('coffin', 60, 'the same coffin, closed, with a plank across it and very many nails'),
    ]),
    ('silk', 2, 2, [
        ('cocoon', 58, 'a large white cocoon of spider silk, as long as a man, that hangs upright from a few thick threads'),
        ('cocoon', 58, 'the same cocoon, bulging on its left side, where the shape of a face presses from inside'),
        ('cocoon', 58, 'the same cocoon, torn open from top to bottom, empty and dark inside'),
        ('bridge', 64, 'the left end of a broken wooden bridge, seen from the side: planks on two thick posts with a rope as a railing, splintered at its right end'),
    ]),
    ('tall', 2, 1, [
        ('nest_rock', 86, 'a high thin needle of grey rock, and on its top a wide nest of branches that glitters with gold coins, rings and spoons'),
        ('great_crystal', 84, 'one huge upright crystal in blue and violet with four smaller ones at its foot'),
    ]),
    ('small', 4, 4, [
        ('purse', 14, 'a full brown leather purse tied with a cord'),
        ('sack', 26, 'a bulging grain sack tied with a rope'),
        ('trap', 24, 'an open iron wolf trap with teeth, lying flat on the ground, seen from the side'),
        ('trap', 22, 'the same iron trap, snapped shut'),
        ('barrel', 26, 'a wooden barrel with iron hoops, standing upright'),
        ('book', 20, 'a thick old dark red book, closed, lying on its side'),
        ('book', 28, 'the same book, open, with grey lines on its pages'),
        ('lantern', 22, 'an old iron lantern with a ring on top, glowing bright turquoise inside'),
        ('lantern', 22, 'the same lantern, gone out and dark'),
        ('egg', 16, 'a large pale blue egg with brown speckles'),
        ('cup', 12, 'a plain clay cup, turned upside down'),
        ('box', 24, 'a small wooden box with iron corners, closed'),
        ('box', 28, 'the same box, open, with gold and gems shining inside'),
        ('firewood', 26, 'a small bundle of firewood tied with string'),
        ('leaves', 34, 'a low wide heap of dry brown and orange leaves'),
        ('bottle', 24, 'a round empty glass bottle with a cork, its glass light blue'),
    ]),
    ('animals', 4, 4, [
        ('sheep', 34, 'a fat white sheep with a black face, standing, seen from the side, looking to the left'),
        ('sheep', 34, 'the same sheep looking at the viewer, surprised'),
        ('sheep', 34, 'the same sheep walking to the left'),
        ('sheep', 34, 'the same sheep jumping to the left, all four legs in the air'),
        ('piglet', 25, 'a brown baby boar with light stripes along its back, lying asleep with closed eyes, facing left'),
        ('piglet', 25, 'the same baby boar standing, wide awake and frightened'),
        ('piglet', 25, 'the same baby boar running to the left, legs stretched'),
        ('piglet', 25, 'the same baby boar running to the left, legs gathered under its body'),
        ('little_flame', 34, 'a tiny creature made of fire, as big as a cat, with two black eyes: sitting and shivering, its flames thin and blue'),
        ('little_flame', 34, 'the same creature sneezing with closed eyes, still blue, with one orange spark flying out to the left'),
        ('little_flame', 34, 'the same creature happy and bright orange, with high flames'),
        ('little_flame', 34, 'the same creature, orange, squeezed into a round glass bottle with a cork, looking out in surprise'),
        ('seedling', 28, 'a tiny tree seedling with two green leaves and a small sleepy face on its thick brown stem, growing out of a little heap of earth'),
        ('seedling', 28, 'the same seedling wide awake with big frightened eyes, its leaves drooping'),
        ('seedling', 28, 'the same seedling smiling with closed eyes, both leaves raised'),
        ('seedling', 28, 'the same seedling dug out, surprised, with a ball of earth and short roots below it'),
    ]),
    ('pieces', 3, 3, [
        ('basket', 40, 'a huge round wicker basket overflowing with green sage leaves'),
        ('painting', 46, 'a piece of grey cave wall with a rough cave painting in white and red, simple like the drawing of a child: three small goblins with big mouths chase one tall man'),
        ('painting', 46, 'the same piece of cave wall, but in the painting the tall man now holds a huge sword, and the three goblins sit around a campfire'),
        ('flowers', 34, 'a dense patch of wide open white and light blue flowers on dark green stems'),
        ('flower', 16, 'one single wide open white and light blue flower on a short stem'),
        ('soup', 18, 'a wooden bowl full of orange soup'),
        ('pickaxe', 32, 'a pickaxe with an iron head and a wooden handle, standing upright'),
        ('board', 24, 'an empty wooden board nailed to a short stick, as a sign'),
        ('planks', 30, 'three new light wooden planks, stacked, and a hammer on top of them'),
    ]),
]

PLACES = {
    (2, 1): ['Left', 'Right'],
    (2, 2): ['Top left', 'Top right', 'Bottom left', 'Bottom right'],
}
# The stage is seen from lower than these were drawn, and so they keep only this share of their height
FLAT = {'pit': 0.42, 'crate': 0.58}
# A person as the style picture would lend everybody face and clothes, so these are a wolf, a mushroom and a chest. See texts.py
STYLES = {'somebody': ['WOLF', 'SPORE'], 'things': ['CHEST', 'SPORE']}


def places_of(columns: int, rows: int) -> list[str]:
    return PLACES.get((columns, rows)) or [f'Row {row + 1}, column {column + 1}' for row in range(rows) for column in range(columns)]


def text_of(subject: list[str], columns: int, rows: int, what: list[str], rules: list[str]) -> str:
    cell = {(2, 2): 'quarter', (2, 1): 'half'}.get((columns, rows), 'cell')
    return ' '.join([
        '$imagegen Generate exactly one square image and stop.',
        *subject,
        *(f'{place}: {text}.' for place, text in zip(places_of(columns, rows), what)),
        *rules,
        'Draw it exactly in the pixel art style of the two attached pictures: the same large square pixels, a black outline one pixel wide, muted colours, light from the top left, strong contrast and clear shapes, so that it stays readable when it is small.',
        'The two attached pictures only show the style. Nothing of what they show appears in the new picture.',
        f'Each one stands in the middle of its {cell} and touches neither another one nor the edge of its {cell}.',
        'Everything is opaque, in solid colours, without speed lines and without blood.',
        f'The background is flat magenta (#FF00FF) everywhere, also between arms and legs, without ground, shadow, glow, frame, grid lines, letters, runes, signs or text.',
    ])


def orders() -> dict[str, tuple[str, list[str]]]:
    """For each sheet its text and its two style pictures."""
    out = {}
    for name, _, _, look, poses in SOMEBODY:
        out[name] = (text_of([
            'Four pictures of one and the same figure for a 16-bit fantasy role-playing game, in ONE square picture, in a grid of 2 by 2, one in the middle of each quarter.',
            f'The figure: {look}.',
            'In every quarter it is exactly the same figure with the same face, the same clothes, the same colours and the same size. Only the pose is another one.',
        ], 2, 2, poses, ['Every picture shows the whole body from the side, turned to the left side of the picture, where the hero of the game stands.']), STYLES['somebody'])
    for name, _, poses in PAIRS:
        out[name] = (text_of([
            'Two figures for a 16-bit fantasy role-playing game, each in two poses, in ONE square picture, in a grid of 2 by 2, one pose in the middle of each quarter.',
            'The upper two show one and the same figure, the lower two show another one. All four have the same size.',
        ], 2, 2, [what for _, what in poses], ['Every picture shows the whole body from the side, turned to the left side of the picture, where the hero of the game stands.']), STYLES['somebody'])
    for name, columns, rows, things in THINGS:
        out[name] = (text_of([
            f'{columns * rows} pictures of things and animals for a 16-bit fantasy role-playing game, in ONE square picture, in a grid of {columns} columns and {rows} rows, one in the middle of each cell.',
        ], columns, rows, [what for _, _, what in things], ['"The same" means: the same shape, the same colours and the same size as in the cell before.']), STYLES['things'])
    return out


def write_orders(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    runs = []
    for sheet, (text, references) in orders().items():
        (out / f'{sheet}.txt').write_text(text + '\n', encoding='utf-8')
        runs.append({'sheet': sheet, 'references': references})
    (out / 'runs.json').write_text(json.dumps(runs, indent=1), encoding='utf-8')
    print(len(runs), 'sheets')


def sheets():
    """For each sheet its columns and rows, who is in which cell, and everybody's size with the pose that has it."""
    for name, size, pose, _, poses in SOMEBODY:
        yield name, 2, 2, [name] * len(poses), {name: (size, pose)}
    for sheet, sizes, poses in PAIRS:
        yield sheet, 2, 2, [name for name, _ in poses], {name: (size, 1) for name, size in sizes.items()}
    for sheet, columns, rows, things in THINGS:
        yield sheet, columns, rows, [name for name, *_ in things], {name: (size, 0) for name, size, _ in reversed(things) if name}


def side_by_side(poses):
    """Everybody stands on the lower edge, and the middle of their body in the middle of their cell."""
    import numpy as np
    from sprites import BLACK, brightness, rim_of
    middles = [round(float(np.where(art[..., 3])[1].mean())) for art in poses]
    half = max(max(middle, art.shape[1] - middle) for middle, art in zip(middles, poses))
    high = max(art.shape[0] for art in poses)
    strip = np.zeros((high, 2 * half * len(poses), 4), np.uint8)
    for index, (middle, art) in enumerate(zip(middles, poses)):
        left = (2 * index + 1) * half - middle
        strip[high - art.shape[0]:, left:left + art.shape[1]] = art
    strip[rim_of(strip[..., 3] > 0) & (brightness(strip) < 60), :3] = BLACK
    return strip


def flattened(cell, share: float):
    height = cell.shape[0]
    return cell[[int(row / share) for row in range(int(height * share))]]


def cut_sheet(path: Path, out: Path, columns: int, rows: int, names: list[str], sizes: dict[str, tuple[int, int]]) -> list[str]:
    from PIL import Image
    from sprites import doubts, figures, paint, trim, without_strays      # needs numpy and Pillow
    cells, said = figures(path, columns, rows), []
    for name, (size, pose) in sizes.items():
        mine = [flattened(cell, FLAT.get(name, 1)) for cell, owner in zip(cells, names) if owner == name]
        scale = size / max(mine[pose].shape[:2])
        poses = [without_strays(trim(paint(cell, scale))) for cell in mine]
        strip = side_by_side(poses)
        Image.fromarray(strip).save(out / f'scene_{name}.webp', lossless=True, quality=100, method=6)
        doubtful = [note for art in poses for note in doubts(art) if 'only' not in note]
        said.append(' '.join([name, str(strip.shape[1] // len(poses)), 'x', str(strip.shape[0]), *doubtful]))
    return said


def cut(source: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor() as pool:
        running = {}
        for sheet, *what in sheets():
            path = source / f'{sheet}.webp'
            running[sheet] = pool.submit(cut_sheet, path, out, *what) if path.exists() else None
        for sheet, job in running.items():
            print('\n'.join(job.result()) if job else f'{sheet} is missing')


if __name__ == '__main__':
    if sys.argv[1] == 'orders':
        write_orders(Path(sys.argv[2]))
    else:
        cut(Path(sys.argv[2]), Path(sys.argv[3]))
