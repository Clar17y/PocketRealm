"""Cuts the sheets that Codex drew from texts.py into the sprites of the game.

    python scripts/monster-art/sprites.py SHEETS OUT [monster ...]

SHEETS holds <monster>-<sheet>.webp, four figures on flat magenta each. Every figure becomes 64 x 64 art pixels, saved
at 128 x 128 as OUT/<affix>/monster_<key>-pixelated-128.webp. The ordinary monster has two poses, `normal` and `attack`.
OUT/monster_<key>-pixelated-128.webp is the one for the game. The `normal` figure gets the size from texts.py, the others
fit to it, so sheet a has to be there. Prints what to look at again. Needs numpy and Pillow.
"""
import sys
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

from people import PEOPLE
from texts import DONE, LEADERS, MONSTERS, key_of, sheets_of, size_of

SIDE = 64       # art pixels of a sprite
GROUND = 3      # free art pixels below the feet
COLOURS = 24    # the most colours of one figure, besides black
BLACK = (0x0a, 0x0a, 0x0c)
MAGENTA = np.array([255, 0, 255])
# How large the body of a variant is, compared with the ordinary figure
GROWTH = {'weak': 0.78, 'tough': 1.08, 'gigantic': 1.5, 'ferocious': 1.05, 'shaman': 1.08, 'ancient': 1.05}
NAMES = {key_of(name): name for name in [*DONE, *(name for name, *_ in MONSTERS)]}
# The game shows the ordinary monster in the middle of its attack, but these stand there proud or look better that way
STANDING = [*LEADERS, 'Goblin Archer']
# Where the second of two drawings is the better one
BETTER = {
    'Cursed Villager': ['normal'], 'Goblin Warrior': ['attack'], 'Bog Witch': ['normal', 'attack', 'tough'],
    'Bandit Scout': ['swift', 'tough'], 'Bandit Lieutenant': ['swift', 'tough'], 'Bandit Enforcer': ['swift'],
    'Bandit Archer': ['swift', 'tough'], 'Bandit Warlord': ['swift'], 'Hag Servant': ['swift', 'tough'],
    'Coven Mother': ['swift', 'tough'], 'Goblin': ['tough'], 'Goblin Archer': ['swift', 'tough'],
    'Goblin Shaman': ['swift', 'tough'], 'Goblin Sapper': ['tough'], 'Goblin Gem Hunter': ['swift', 'tough'],
    'Goblin Tunneler': ['tough'], 'Goblin Artificer': ['tough'], 'Goblin King': ['tough'], 'Fae Knight': ['swift', 'tough'],
    'Fae Queen': ['tough'], 'Dryad': ['swift', 'tough'], 'Zombie': ['tough'], 'Skeleton': ['swift', 'tough'],
    'Skeletal Knight': ['swift', 'tough'], 'Death Knight': ['swift', 'tough'], 'Wraith': ['swift', 'tough'],
    'Naga Warrior': ['swift'],
}
# Something thrown that lies nearer to another figure: a point of it on the sheet, and the number of its own figure
THROWN = {'bog_witch-a': (594, 894, 3)}
# Codex gave them the skin of a human. With a long nose and a sack of gems that comes too close to a hateful caricature
GREENER = ['Goblin Gem Hunter']


# ---------------------------------------------------------------- pictures in general

def oklab(rgb):
    """Colours as the eye sees them: equal distances look equally different."""
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    m1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
    m2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.4072226460, -0.4328657730]])
    return np.cbrt(c @ m1.T) @ m2.T


def brightness(rgb):
    return rgb[..., :3] @ np.array([0.299, 0.587, 0.114])


def spill(rgb):
    """How much magenta is in a colour: much red and blue, little green."""
    return np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]


def label(mask):
    """Connected groups of a small boolean picture, corners count as a connection."""
    h, w = mask.shape
    out, n = np.zeros((h, w), int), 0
    for y, x in zip(*np.where(mask)):
        if out[y, x]:
            continue
        n += 1
        stack = [(y, x)]
        out[y, x] = n
        while stack:
            a, b = stack.pop()
            for j in range(max(0, a - 1), min(h, a + 2)):
                for i in range(max(0, b - 1), min(w, b + 2)):
                    if mask[j, i] and not out[j, i]:
                        out[j, i] = n
                        stack.append((j, i))
    return out, n


def box(a, r):
    """Mean over a square of 2r + 1 pixels."""
    for axis in (0, 1):
        c = np.cumsum(np.pad(a, [(r + 1, r) if i == axis else (0, 0) for i in range(a.ndim)]), axis)
        n = a.shape[axis]
        a = np.take(c, np.arange(2 * r + 1, n + 2 * r + 1), axis) - np.take(c, np.arange(0, n), axis)
    return a


def grow(mask, r):
    return box(mask.astype(float), r) > 1e-9


def rim_of(shown):
    """Art pixels with nothing next to them on at least one side."""
    full = np.pad(shown, 1)
    return shown & ~(full[:-2, 1:-1] & full[2:, 1:-1] & full[1:-1, :-2] & full[1:-1, 2:])


# ---------------------------------------------------------------- from the sheet to one figure and its pixel grid

def figures(path, cols=2, rows=2, step=4):
    """One crop per cell. Groups of pixels belong to the cell that holds their middle, so that a sword that reaches
    over the border of its cell stays whole and does not appear in the neighbour. Small ones, such as sparks, belong to
    the nearest figure."""
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.int32)
    h, w = rgb.shape[:2]
    solid = spill(rgb) < 120
    small = solid[:h // step * step, :w // step * step].reshape(h // step, step, w // step, step).mean((1, 3)) > 0.3
    groups, n = label(small)
    places = [np.argwhere(groups == g) for g in range(n + 1)]
    size = np.array([0, *(len(place) for place in places[1:])])
    owner = np.full(n + 1, -1)
    for g in range(1, n + 1):
        y, x = places[g].mean(0) * step
        high, wide = np.ptp(places[g], 0)
        if high > 4 or wide < 4 * high:     # otherwise it is a speed line
            owner[g] = min(rows - 1, int(y / h * rows)) * cols + min(cols - 1, int(x / w * cols))
    large = [max(np.where(owner == cell)[0], key=lambda g: size[g], default=0) for cell in range(cols * rows)]
    for g in range(1, n + 1):
        if owner[g] >= 0 and size[g] < 0.03 * size.max():
            middle = places[g].mean(0)
            away = [np.abs(places[main] - middle).sum(1).min() if size[main] >= 0.03 * size.max() else np.inf for main in large]
            owner[g] = int(np.argmin(away))
    if path.stem in THROWN:
        x, y, cell = THROWN[path.stem]
        owner[groups[y // step, x // step]] = cell
    out = []
    for cell in range(cols * rows):
        other = np.zeros((h, w), bool)
        big = np.kron((groups > 0) & (owner[groups] != cell), np.ones((step, step), bool))
        other[:big.shape[0], :big.shape[1]] = grow(big, step) & np.kron(owner[groups] != cell, np.ones((step, step), bool))
        mine = np.where(other[..., None], MAGENTA, rgb)
        if not (owner == cell).any():
            out.append(None)
            continue
        ys, xs = np.where(groups_of(groups, owner, cell))
        y0, y1, x0, x1 = (ys.min() - 2) * step, (ys.max() + 3) * step, (xs.min() - 2) * step, (xs.max() + 3) * step
        part = mine[max(0, y0):y1, max(0, x0):x1]
        good = spill(part) < 120
        ys, xs = np.where(good.sum(1) > 2)[0], np.where(good.sum(0) > 2)[0]
        out.append(part[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1])
    return out


def groups_of(groups, owner, cell):
    return (groups > 0) & (owner[groups] == cell)


def lines(rgb, axis, count):
    """Grid lines for `count` art pixels: about the same distance apart, but wherever possible on the edges between two
    colours, so that the sprite is as sharp as the drawing."""
    n = rgb.shape[axis]
    diff = np.abs(np.diff(rgb, axis=axis)).sum(2).sum(1 - axis).astype(float)
    edge = np.zeros(n + 1)
    edge[1:n] = np.minimum(diff / (np.percentile(diff, 95) + 1e-6), 1.5)
    size = n / count
    gaps = np.arange(max(1, int(size * 0.7)), int(np.ceil(size * 1.35)) + 1)
    cost = 2 * ((gaps - size) / size) ** 2
    before = np.arange(n + 1)[:, None] - gaps
    best = np.full(n + 1, -np.inf)
    best[0] = 0
    chosen = []
    for _ in range(count):
        value = np.where(before >= 0, best[np.maximum(before, 0)], -np.inf) - cost
        chosen.append(gaps[value.argmax(1)])
        best = value.max(1) + edge
    out = [n]
    for gap in reversed(chosen):
        out.append(out[-1] - gap[out[-1]])
    return np.array(out[::-1])


# ---------------------------------------------------------------- from the figure to the sprite

def split(rgb, size):
    """The background, and the pixels next to it that it has coloured.

    Poison, smoke and violet cloth have almost the colour of the background. So only pure magenta counts everywhere, and
    what could be a mixture with it only right beside it."""
    r, g, b = (rgb[..., i] for i in range(3))
    away, low = np.maximum(np.maximum(255 - r, g), 255 - b), np.minimum(r, b)
    pure = away < 40
    blend = (away < 80) | ((low > 120) & (g < 45) & (np.abs(r - b) < 45) & ((low > 165) | (g < 22)))
    back = pure | (blend & grow(pure, round(size * 0.6)))
    return back, grow(back, 2) & ~back & (spill(rgb) > 25)


def unmix(rgb, back, size, ghost):
    """Takes the background out of pale pixels next to it, such as white threads, out of pink holes in fur, and out of
    everything that is pink in a ghost, which is only blue and white."""
    c = rgb.astype(float)
    r, b = c[..., 0], c[..., 2]
    share = np.clip(spill(c), 0, 200) / 255
    pinkish = (r - b > -16) & (r - b < 45)
    take = pinkish & ((grow(back, round(size * 0.7)) & (brightness(c) > 140)) | ((r > 205) & (b > 195) & (share > 0.15)))
    if ghost:
        take |= share > 0.03
    clean = (c - share[..., None] * MAGENTA) / (1 - share[..., None])
    return np.where((take & ~back)[..., None], np.clip(clean, 0, 255), c)


def centres(lab, least):
    """The colours of the figure: farthest first among those that enough pixels have, then k-means."""
    cells = np.round(lab / 0.02).astype(int) + 100
    _, where, size = np.unique(cells @ np.array([1000000, 1000, 1]), return_inverse=True, return_counts=True)
    mean = np.stack([np.bincount(where, lab[:, i]) / size for i in range(3)], 1)
    dist = ((mean[:, None] - mean[None]) ** 2).sum(2)
    crowd = (dist < 0.035 ** 2) @ size      # pixels with about the same colour
    usable = crowd >= least
    if not usable.any():
        usable[:] = True
    chosen = [int(np.where(usable, size, 0).argmax())]
    far = dist[chosen[0]].copy()
    while len(chosen) < COLOURS:
        value = np.where(usable, far * np.minimum(1, crowd / (4 * least)) ** 0.5, 0)
        c = int(value.argmax())
        if far[c] < 0.04 ** 2 or not value[c]:
            break
        chosen.append(c)
        far = np.minimum(far, dist[c])
    mid = mean[chosen].copy()
    for _ in range(10):
        who = closest(mean, mid)
        for c in range(len(mid)):
            mine = who == c
            if mine.any():
                mid[c] = (mean[mine] * size[mine, None]).sum(0) / size[mine].sum()
    return mid


def closest(points, mid):
    return ((points[:, None] - mid[None]) ** 2).sum(2).argmin(1)


def shining_through(fig, who, n, near_back):
    """Small pink groups along the rim, such as the holes of a chain, are background that shines through."""
    bad = np.zeros(n, bool)
    for c in range(n):
        mine = who == c
        if mine.any():
            r, g, b = np.median(fig[mine], 0)
            share = mine.mean()
            bad[c] = min(r, b) - g > 40 and abs(r - b) < 60 and (share < 0.0012 or (share < 0.015 and near_back[mine].mean() > 0.6))
    return bad


def spark(lab, solid, size):
    """0 to 1: how much brighter or more colourful a pixel is than the art pixels around it, such as an eye or a tooth."""
    r = round(size * 2.2)
    n = box(solid.astype(float), r) + 1e-6
    vivid = np.hypot(lab[..., 1], lab[..., 2])
    light = lab[..., 0] - box(lab[..., 0] * solid, r) / n
    more = vivid - box(vivid * solid, r) / n
    return np.clip(np.maximum(light / 0.35, more / 0.16), 0, 1) ** 1.5


def stroke(lab, solid, size):
    """0 to 1: how much darker a pixel is than the light art pixels around it, such as an eyebrow, but not the outline."""
    r = round(size * 1.6)
    around = box(lab[..., 0] * solid, r) / (box(solid.astype(float), r) + 1e-6)
    inside = box(solid.astype(float), round(size * 1.2)) > 0.97
    return np.clip((around - lab[..., 0]) / 0.3, 0, 1) ** 1.5 * (inside & (around > 0.45))


def body_of(fig):
    """The size of a body whatever its pose, in pixels of the sheet."""
    return (spill(fig) < 120).sum() ** 0.5


def paint(fig, scale, ghost=False, face=False):
    """A figure of the sheet in art pixels (RGBA). `scale` is the number of art pixels for one pixel of the sheet.

    Every pixel of the sheet gets one of the figure's own colours. Then the colours vote in every art pixel, and rare
    colours have more say, so that eyes, teeth and drops survive although they cover only a part of it. A human `face`
    lives from its eyebrows and mouth, so dark strokes have more say there too."""
    size = 1 / scale
    h, w = (max(1, round(side * scale)) for side in fig.shape[:2])
    back, stained = split(fig, size)
    fig = unmix(fig, back, size, ghost)
    lab = oklab(fig) * np.array([1.0, 1.5, 1.5])
    flat = np.zeros(back.shape, bool)
    flat[:-1, :-1] = np.abs(np.diff(fig, axis=0)).max(2)[:, :-1] + np.abs(np.diff(fig, axis=1)).max(2)[:-1] < 30
    use = flat & ~back & ~stained
    mid = centres(lab[use], least=0.18 * size * size)
    bad = shining_through(fig[use], closest(lab[use], mid), len(mid), grow(back, round(size))[use])
    if bad.any():
        back[~back] = bad[closest(lab[~back], mid)]
        mid, use = mid[~bad], use & ~back

    solid, n = ~back, len(mid)
    who = np.full(back.shape, -1)
    who[solid] = closest(lab[solid], mid)
    colours = np.array([np.median(fig[use & (who == c)], 0) if (use & (who == c)).any() else (0, 0, 0) for c in range(n)])

    xs, ys = lines(fig, 1, w), lines(fig, 0, h)
    row = np.clip(np.searchsorted(ys, np.arange(fig.shape[0]), 'right') - 1, 0, h - 1)
    col = np.clip(np.searchsorted(xs, np.arange(fig.shape[1]), 'right') - 1, 0, w - 1)
    cell = row[:, None] * w + col[None]

    def count(weight, of):
        return np.bincount(cell[of] * n + who[of], weight[of], h * w * n).reshape(h * w, n)

    # The border of an art pixel is a mixture with its neighbour
    weight = np.ones(back.shape)
    for at in (ys[1:-1], ys[1:-1] - 1):
        weight[np.clip(at, 0, fig.shape[0] - 1)] = 0.3
    for at in (xs[1:-1], xs[1:-1] - 1):
        weight[:, np.clip(at, 0, fig.shape[1] - 1)] = 0.3
    notable = np.maximum(spark(lab, solid, size), stroke(lab, solid, size) if face else 0)
    loud = weight * (1 + 2 * notable)
    votes = solid & ~stained
    total = np.bincount(who[votes], minlength=n) / max(1, votes.sum())
    say = np.clip((total / total.max() + 1e-9) ** -0.3, 1, 3)
    plain, vote, rest = count(weight, votes), count(loud, votes) * say, count(loud, solid)
    unclear = (plain.sum(1) < 1e-9).reshape(h, w)
    plain, vote = (np.where(v.sum(1, keepdims=True) > 0, v, rest) for v in (plain, vote))
    shown = (np.bincount(cell.ravel(), solid.ravel().astype(float), h * w) / np.bincount(cell.ravel(), minlength=h * w)).reshape(h, w) >= 0.5
    # On the rim the outline decides, rare colours have no more say there than others
    rim = rim_of(shown)
    best = tidy(np.where(rim.ravel()[:, None], plain, vote).argmax(1).reshape(h, w), shown, colours)
    art = np.zeros((h, w, 4), np.uint8)
    art[shown, :3] = np.round(colours[best[shown]])
    art[rim & unclear, :3] = BLACK
    art[shown, 3] = 255
    return art


def trim(art):
    ys, xs = np.where(art[..., 3].any(1))[0], np.where(art[..., 3].any(0))[0]
    return art[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1]


def tidy(best, shown, colours):
    """A single art pixel that differs little from its surroundings takes their colour."""
    h, w = best.shape
    out = best.copy()
    for y, x in zip(*np.where(shown)):
        near = [best[j, i] for j in range(max(0, y - 1), min(h, y + 2)) for i in range(max(0, x - 1), min(w, x + 2))
                if (j, i) != (y, x) and shown[j, i]]
        if near and best[y, x] not in near:
            away = np.abs(colours[near] - colours[best[y, x]]).sum(1)
            if away.min() < 60:
                out[y, x] = near[int(away.argmin())]
    return out


def without_strays(art):
    """Drops loose art pixels beside the figure, which would lift it off the ground, and the last specks of a thin string."""
    groups, n = label(art[..., 3] > 0)
    sizes = np.bincount(groups.ravel())[1:]
    ys, xs = np.where(groups == sizes.argmax() + 1)
    top, bottom, left, right = ys.min(), ys.max(), xs.min(), xs.max()
    for g in range(1, n + 1):
        ys, xs = np.where(groups == g)
        outside = ys.min() < top or ys.max() > bottom or xs.min() < left or xs.max() > right
        speck = sizes[g - 1] < 5 and brightness(art[groups == g]).max() < 60
        if speck or (sizes[g - 1] < 4 and outside):
            art[groups == g] = 0
    return art


def greener(art):
    """The pale skin of a goblin becomes green: red and green change places."""
    r, g, b = (art[..., i].astype(float) for i in range(3))
    tone, depth = (g - b) / (np.abs(r - b) + 1e-6), 1 - b / (r + 1e-6)
    pale = (r > 97) & (tone > 0.47) & (tone < 0.73) & (depth > 0.33) & (depth < 0.5)
    art[pale, :2] = art[pale, 1::-1]
    return art


def place(art, ground=None):
    """Puts a figure in the middle of the sprite, or its feet on the ground, and makes its dark rim black."""
    h, w = art.shape[:2]
    out = np.zeros((SIDE, SIDE, 4), np.uint8)
    y = (SIDE - h) // 2 if ground is None else SIDE - h - min(ground, (SIDE - h) // 2)
    x = (SIDE - w) // 2
    out[y:y + h, x:x + w] = art
    out[rim_of(out[..., 3] > 0) & (brightness(out) < 60), :3] = BLACK
    return out


def save(art, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(art).resize((SIDE * 2, SIDE * 2), Image.NEAREST).save(path, lossless=True, quality=100, method=6)


# ---------------------------------------------------------------- all sheets

def doubts(art):
    """What is worth a look: the reasons why this sprite may need a correction or a new drawing."""
    shown = art[..., 3] > 0
    colour = art[shown][:, :3].astype(int)
    pink = (spill(colour) > 50) & (np.abs(colour[:, 0] - colour[:, 2]) < 60)
    parts = label(shown)[1]
    return [text for text, true in (
        (f'only {shown.sum()} art pixels', shown.sum() < 350),
        (f'{pink.sum()} pink art pixels', 0 < pink.sum() < 40),
        (f'{parts} loose parts', parts > 4),
        ('very dark', np.median(brightness(colour)) < 38),
    ) if true]


def cut(job):
    monster, sheets, out = job
    name, file = NAMES[monster], f'monster_{monster}-pixelated-128.webp'
    full = size_of(name) + 6    # Codex draws finer than it was asked to, so there is enough detail for a little more
    notes, body, ordinary = [], 0, {}
    for sheet, affixes in sheets_of(name).items():
        path = sheets / f'{monster}-{sheet}.webp'
        if not path.exists():
            continue
        figs = figures(path)
        # Riders and shields make a body larger, so human-like variants keep the sizes that they have beside each other
        sides = [max(fig.shape[:2]) for affix, fig in zip(affixes, figs) if fig is not None and affix not in ('weak', 'gigantic')]
        together = full / np.median(sides) if name in PEOPLE and sheet != 'a' and sides else 0
        for affix, fig in zip(affixes, figs):
            if fig is None:
                notes.append(f'{monster} {affix}: no figure')
                continue
            affix, _, second = affix.partition('-')
            wish = together or (body * GROWTH.get(affix, 1) / body_of(fig) if body else full / max(fig.shape[:2]))
            scale = min(wish, (SIDE - GROUND) / fig.shape[0], SIDE / fig.shape[1])
            body = body or body_of(fig) * scale
            ghost = affix == 'spectral'
            art = paint(fig, scale, ghost, face=name in PEOPLE and not ghost)
            art = greener(art) if name in GREENER and sheet != 'a' else art
            art = place(trim(without_strays(art)), GROUND)
            notes += [f'{monster} {affix}{second}: {doubt}' for doubt in doubts(art)]
            if bool(second) != (affix in BETTER.get(name, [])):
                save(art, out / f'{affix}-spare' / file)
                continue
            save(art, out / affix / file)
            # A long lunge to the left would make some figures too small
            if affix == 'normal' or (affix == 'attack' and name not in STANDING and scale > 0.94 * wish):
                ordinary[affix] = art
    if ordinary:
        save(ordinary.get('attack', ordinary.get('normal')), out / file)
    return notes


def main(sheets, out, only):
    jobs = [(monster, sheets, out) for monster in only or NAMES if (sheets / f'{monster}-a.webp').exists()]
    with Pool() as pool:
        for notes in pool.imap(cut, jobs):
            for note in notes:
                print(note)
    print(len(jobs), 'monsters cut')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:])
