"""The pictures of the combat moves: the drawing orders, four moves on a sheet, and the way from the sheets to the game.

    python scripts/monster-art/moves.py orders OUT          writes OUT/moves-<number>.txt and OUT/runs.json
    python scripts/monster-art/moves.py cut SHEETS OUT      cuts SHEETS/moves-<number>-<version>.webp into
                                                            OUT/<version>/move_<id>-pixelated-128.webp

A tile shows a picture at 36 CSS pixels, so each move is one large simple shape. The numbers for stamina and mana cover
the two left corners of a tile. The potions are missing here, because their tiles show the real potions.
"""
import json
import sys
from pathlib import Path

PLACES = ['Top left', 'Top right', 'Bottom left', 'Bottom right']
# Style pictures: an item and a figure with flames that have a black outline (see texts.py for the names)
STYLES = ['raw2/vanguard_gauntlets:3', 'raw3/caldera_cult:2']
FILLED = 58     # of the 64 art pixels of a picture

MOVES = [
    ('light_attack', 'a small steel dagger at the lower end of one long, thin, curved white slash'),
    ('normal_attack', 'a steel sword in mid-swing in front of one broad, crescent-shaped white slash'),
    ('heavy_attack', 'a huge, broad greatsword that comes down steeply, with a thick white and orange slash behind it and orange sparks at its tip'),
    ('power_strike', 'a sword that thrusts straight to the upper right, inside a pointed cone of golden force'),

    ('cleave', 'one very wide, thick, crescent-shaped white and red slash that runs from one side to the other, and three small dark figures cut by it, side by side'),
    ('whirlwind', 'a large grey and white whirlwind, wide at the top and narrow at the bottom, with three steel sword blades that stick out of it to different sides'),
    ('rending_slash', 'three long, parallel, slanted claw-like gashes, bright red with dark red edges, and a few red drops below them'),
    ('venomous_strike', 'a curved steel blade covered with thick, bright green poison that drips from it in long drops, with two round green bubbles'),

    ('devastating_blow', 'a massive steel warhammer that hits the ground, with cracks in the ground and grey stones flying to both sides'),
    ('execute', 'a large headsman\'s axe with a broad curved blade, falling straight down above a white skull'),
    ('titans_wrath', 'a giant clenched fist of grey stone, with jagged golden lightning all around it'),
    ('flame_sword', 'an upright sword, its blade wrapped in big orange and yellow flames from the hilt to the tip'),

    ('defend', 'a large round wooden shield with an iron rim and an iron boss, seen from the front, with white sparks at its right edge'),
    ('counter', 'two steel sword blades that cross, with one big bright white and yellow star where they meet'),
    ('ward', 'a light blue dome of solid magic with a white star of light on it, and a violet lightning bolt that breaks into pieces on its right side'),
    ('taunt', 'a big shouting mouth, wide open, with teeth and a red tongue, and five sharp yellow lines of sound that burst out of it to the right'),

    ('battle_cry', 'a large curved war horn with golden rings, and three thick red waves of sound in front of its wide end'),
    ('berserker_rage', 'a horned iron helmet from the front with two glowing red eyes in the dark, surrounded by red flames'),
    ('rally', 'a raised banner in red and gold on a pole with a golden tip, with thick rays of golden light behind it'),
    ('eagle_eye', 'one big golden eagle\'s eye with a black pupil and a stern brow, framed by brown and white feathers'),

    ('aimed_shot', 'a round archery target with red and white rings, with an arrow in the middle of it'),
    ('piercing_shot', 'a thick arrow that flies to the right and has broken through an upright steel plate, with splinters of steel around the hole'),
    ('crippling_shot', 'a brown leather boot, nailed to the ground by an arrow that comes from above'),
    ('barbed_arrow', 'one very large serrated steel arrowhead with many hooks that points to the upper right, with a short piece of its shaft and three red drops'),

    ('volley', 'five arrows that fall steeply side by side, all pointing down, with short white lines behind them'),
    ('scatter_shot', 'five arrows that fan out like a hand from one point at the bottom to the top'),
    ('snipers_mark', 'a large bright red crosshair in front of the dark blue outline of a hooded head and shoulders'),
    ('death_mark', 'a glowing violet skull, with an arrow through it from the upper right to the lower left'),

    ('flame_arrow', 'an arrow that flies to the upper right, its head a big ball of orange fire, with a long tail of flames along the shaft'),
    ('shadow_arrow', 'an arrow that flies to the upper right, made of black and violet smoke, with curling violet wisps behind it'),
    ('fire_bolt', 'a round ball of bright yellow and orange fire that flies to the right, with a short tail of three tongues of flame'),
    ('meteor_strike', 'a big glowing rock with cracks of lava that falls to the lower left, with a broad trail of fire and smoke above it'),

    ('frost_nova', 'a ring of large, pointed light blue ice shards that burst out to all sides from a bright white centre'),
    ('blizzard', 'a spiral of white and blue wind with two big white snowflakes and three splinters of ice in it'),
    ('earth_spikes', 'four jagged brown-grey spikes of stone of different heights that break out of cracked ground'),
    ('arcane_blast', 'a round ball of violet and light blue energy with a white core, that bursts in eight thick pointed rays'),

    ('life_drain', 'a red heart at the top right, from which a thick red stream flows in a curve into an open, dark grey clawed hand at the bottom left'),
    ('curse', 'a ragged cloth doll with button eyes and three long needles in it, in front of a cloud of violet smoke'),
    ('enfeeble', 'a cracked, rusty sword with a limp, drooping blade that bends down like rubber, in a violet mist'),
    ('enhanced_fortitude', 'a shining golden breastplate with broad shoulders and a white star of light on the chest'),

    ('minor_heal', 'a thick, bright green cross with a light green edge, with three small yellow sparks around it'),
    ('regeneration', 'two large green leaves that chase each other in a circle around a small warm yellow light'),
    ('heal_ally', 'a big heart in bright green with a golden edge, with thick rays of golden light behind it'),
    ('fortify', 'a sturdy castle tower with battlements, made of light blue blocks of magic with white edges'),
]


def text_of(four: list[tuple[str, str]]) -> str:
    icons = [f'{place}: {move.replace("_", " ").upper()}: {what}.' for place, (move, what) in zip(PLACES, four)]
    return ' '.join([
        '$imagegen Generate exactly one square image and stop.',
        'Four icons for the combat moves of a 16-bit fantasy role-playing game, in ONE square picture, in a grid of 2 by 2, one icon in the middle of each quarter.',
        *icons,
        'Every icon is one large, simple motif with big shapes, two or three strong colours and few details, so that it is recognised at once when it is only as large as a fingertip.',
        'Draw them exactly in the pixel art style of the two attached pictures: the same large square pixels, a black outline one pixel wide around everything, also around flames, light, wind and smoke, light from the top left and strong contrast.',
        'The two attached pictures only show the style, nothing of what they show appears in the icons.',
        'Every icon is about 56 art pixels wide and 56 art pixels high, and touches neither another icon nor the edge of its quarter.',
        'In the top left corner and in the bottom left corner of every quarter there is nothing important.',
        'Everything is opaque, in solid colours.',
        'The background is flat magenta (#FF00FF) everywhere, also between the parts of an icon, without ground, shadow, glow, frame, grid lines, letters or text.',
    ])


def write_orders(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    runs = []
    for number, at in enumerate(range(0, len(MOVES), 4), 1):
        file = f'moves-{number:02}'
        (out / f'{file}.txt').write_text(text_of(MOVES[at:at + 4]) + '\n', encoding='utf-8')
        runs.append({'sheet': file, 'references': STYLES})
    (out / 'runs.json').write_text(json.dumps(runs, indent=1), encoding='utf-8')
    print(len(runs), 'sheets for', len(MOVES), 'moves')


def cut(sheets: Path, out: Path) -> None:
    from sprites import figures, paint, place, save, trim      # needs numpy and Pillow
    for path in sorted(sheets.glob('moves-*-*.webp')):
        _, number, version = path.stem.split('-')
        four = MOVES[int(number) * 4 - 4:int(number) * 4]
        for (move, _), figure in zip(four, figures(path)):
            icon = place(trim(paint(figure, FILLED / max(figure.shape[:2]))))
            save(icon, out / version / f'move_{move}-pixelated-128.webp')


if __name__ == '__main__':
    if sys.argv[1] == 'orders':
        write_orders(Path(sys.argv[2]))
    else:
        cut(Path(sys.argv[2]), Path(sys.argv[3]))
