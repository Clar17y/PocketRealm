"""The pictures of Light, Normal and Heavy Attack with a bow and with a staff, in the style of all other moves.

    python scripts/monster-art/basic_attacks.py OUT     writes OUT/move_<id>_<bow or staff>-pixelated-128.webp

They are drawn here, without Codex: an arrow and a ball of magic are simple shapes. 64 x 64 art pixels with a black
outline, saved twice as large. Needs numpy and Pillow.
"""
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE = 64
Y, X = np.mgrid[0:SIZE, 0:SIZE] + 0.5

# From light to dark, taken from the pictures of the other moves
STEEL = ['f8f9f7', 'c5c7c7', '8f8f96', '635e71']
WOOD = ['e09f58', 'c27742', '9e5734', '714131']
FEATHER = ['fefdf5', 'f0e6d2', 'd6c3a5', '9b8a76']
WHITE = ['fefdf5', 'fefdf5', 'd7d8d7', 'bbbbbe']
FLAME = ['fefaeb', 'fdce6a', 'fba726', 'f98216', 'd9560f']
VIOLET = ['fefefe', 'e39bfa', 'd866fb', 'a451fa', '7b1ede', '5c11b4']
BRASS = 'fdd06d'
OUTLINE = '0a0a0c'


class Layer:
    def __init__(self):
        self.pixels = np.zeros((SIZE, SIZE, 4), np.uint8)

    def paint(self, mask, colour):
        self.pixels[mask] = [*bytes.fromhex(colour), 255]
        return self

    def shade(self, mask, share, ramp):
        """The share of a pixel goes from 0, the first colour, to 1, the last one."""
        steps = np.clip((share * len(ramp)).astype(int), 0, len(ramp) - 1)
        for index, colour in enumerate(ramp):
            self.paint(mask & (steps == index), colour)
        return self

    def outline(self):
        solid = self.pixels[..., 3] > 0
        around = np.zeros_like(solid)
        around[1:] |= solid[:-1]
        around[:-1] |= solid[1:]
        around[:, 1:] |= solid[:, :-1]
        around[:, :-1] |= solid[:, 1:]
        return self.paint(around & ~solid, OUTLINE)

    def put(self, layer):
        """Another layer on top of this one."""
        mask = layer.pixels[..., 3] > 0
        self.pixels[mask] = layer.pixels[mask]
        return self

    def save(self, path):
        Image.fromarray(self.pixels).resize((SIZE * 2, SIZE * 2), Image.NEAREST).save(path, lossless=True)


def away(start, angle, distance):
    """Angles are in degrees, 90 is up."""
    return start[0] + math.cos(math.radians(angle)) * distance, start[1] - math.sin(math.radians(angle)) * distance


def behind(tip, angle):
    """How far each pixel lies behind a tip that points to the angle, and how far beside it, the lit side first."""
    dx, dy = math.cos(math.radians(angle)), -math.sin(math.radians(angle))
    beside = (X - tip[0]) * -dy + (Y - tip[1]) * dx
    return (tip[0] - X) * dx + (tip[1] - Y) * dy, beside if dx >= 0 else -beside


def arrow(tip, angle, length, scale):
    back, beside = behind(tip, angle)
    aside = np.abs(beside)
    half = 1.5 * scale
    shaft = Layer().shade((back > 6 * scale) & (back < length) & (aside < half), (beside / half + 1) / 2, WOOD[:3])

    start, half = length - 14 * scale, 5.2 * scale
    swept = back - aside * 0.9
    blade = (swept > start) & (back + aside * -0.9 < length - 1) & (aside < half)
    feathers = Layer().shade(blade, np.where(beside < 0, 0.1, 0.6) + (aside > half - 1.3) * 0.2, FEATHER)
    feathers.paint(blade & (aside > 1.6 * scale) & (np.abs((swept - start) % (4.6 * scale)) < 0.9), FEATHER[3])
    feathers.paint(blade & (aside < 0.9), WOOD[2])

    long, half = 13 * scale, 5.6 * scale
    metal = (back > 0) & (back < long + aside * 0.7) & (aside < half * np.minimum(1, back / long) + 0.3)
    head = Layer().shade(metal, np.where(beside < -0.6, 0.05, np.where(beside < 0.8, 0.3, 0.6)), STEEL)
    return shaft.outline().put(feathers.outline()).put(head.outline())


def bow(centre, radius, angle):
    """It points to the angle, and its string is drawn back."""
    back, aside = behind(centre, angle)
    ahead = -back
    turn = np.abs(np.degrees(np.arctan2(aside, ahead))) / 74
    thick = 3.1 * (1 - turn ** 2 * 0.55)
    # The tips bend forward.
    inside = radius + turn ** 4 * 3 - np.hypot(ahead, aside)
    wood = (turn < 1) & (np.abs(inside) < thick)
    limbs = Layer().shade(wood, (inside / thick + 1) / 2, WOOD)
    limbs.shade(wood & (turn < 0.15), (inside / thick + 1) / 2, STEEL[1:])

    string = Layer()
    nock = -radius * 0.32
    for side in (-1, 1):
        dx, dy = (radius + 3) * math.cos(math.radians(74)) - nock, side * (radius + 3) * math.sin(math.radians(74))
        long = math.hypot(dx, dy)
        share = ((ahead - nock) * dx + aside * dy) / long
        string.paint((share > 0) & (share < long - 1) & (np.abs((ahead - nock) * dy - aside * dx) / long < 0.75), WHITE[0])
    return string.outline().put(limbs.outline())


def streak(end, angle, length, width, ramp, bend=0.0):
    """A trail as wide as `width` at its end, and thin where it began."""
    back, beside = behind(end, angle)
    share = np.clip(back / length, 0, 1)
    beside = beside - bend * np.sin(share * math.pi)
    half = np.maximum(width / 2 * (1 - share) ** 0.75, 0.75)
    return Layer().shade((back > 0) & (back < length) & (np.abs(beside) < half), (beside / half + 1) / 2, ramp)


def ball(centre, radius):
    light = np.hypot(X - centre[0] + radius * 0.3, Y - centre[1] + radius * 0.3)
    return Layer().shade(np.hypot(X - centre[0], Y - centre[1]) < radius, light / (radius * 1.25), VIOLET)


def splash(foot, reach, width, ramp, tongues):
    """Tongues, each with an angle and its share of the reach, that fly up where something strikes the ground."""
    layer = Layer()
    for angle, share in tongues:
        long = reach * share
        back, beside = behind(away(foot, angle, long), angle)
        part = np.clip(back / long, 0, 1)
        layer.shade((back > 0) & (back < long) & (np.abs(beside) < width / 2 * np.sin(part * math.pi * 0.62)), 1 - part, ramp)
    return layer


def light_bow():
    layer = Layer()
    for aside, start, length, width in ((0, 46, 34, 3.6), (-9.5, 41, 24, 2.8), (9.5, 41, 24, 2.8)):
        layer.put(streak(away(away((60, 4), 225, start), -45, aside), 45, length, width, WHITE).outline())
    return layer.put(arrow((60, 4), 45, 51, 1.15))


def normal_bow():
    return bow((22, 42), 27, 45).put(arrow((59, 5), 45, 53, 1.1))


def heavy_bow():
    layer = streak((15, 49), 232, 48, 26, FLAME[3::-1]).outline().put(arrow((21, 56), 232, 54, 1.2))
    tongues = [(8, 1.1), (32, 0.95), (58, 0.7), (122, 0.7), (150, 0.9), (172, 0.85)]
    return layer.put(splash((21, 58), 20, 6, FLAME[1:], tongues).outline())


def light_staff():
    layer = Layer()
    for aside, length, width in ((-6.8, 36, 10.4), (6.8, 36, 10.4), (0, 50, 13.8)):
        layer.put(streak(away((45, 19), -45, aside), 45, length, width, VIOLET[2:5], bend=aside / 5.5))
    return layer.put(ball((45, 19), 11)).outline()


def normal_staff():
    centre = (43, 21)
    rays = Layer()
    for angle in range(-45, 136, 45):
        back, beside = behind(away(centre, angle, 19 if angle % 90 else 17.5), angle)
        rays.paint((back > 0) & (back < 5.5) & (np.abs(beside) < 1.2), VIOLET[1])

    back, beside = behind((36, 28), 45)
    pole = Layer().shade((back > -1) & (back < 42) & (np.abs(beside) < 2.4), (beside / 2.4 + 1) / 2, WOOD)
    pole.paint((back > 1) & (back < 4) & (np.abs(beside) < 3.2), BRASS)
    pole.paint((back > 36) & (back < 39.5) & (np.abs(beside) < 3), BRASS)

    # Two prongs hold the ball. They are open at the top right.
    back, beside = behind(centre, 45)
    turn = np.degrees(np.arctan2(np.abs(beside), back)) / 112
    mask = (turn < 0.96) & (np.abs(np.hypot(back, beside) - 11.5) < 2.7 * (1 - np.clip(turn, 0, 1) ** 2))
    prongs = Layer().shade(mask, (X - centre[0] + Y - centre[1]) / 36 + 0.5, WOOD)
    return rays.outline().put(pole.outline()).put(prongs.outline()).put(ball(centre, 9).outline())


def heavy_staff():
    foot = (25, 58)
    layer = streak((24, 54), 234, 60, 26, VIOLET[4:0:-1]).outline()
    tongues = [(4, 0.9), (24, 0.95), (46, 0.8), (72, 0.62), (98, 0.7), (122, 0.85), (146, 0.9), (172, 0.85)]
    layer.put(splash(foot, 27, 9, VIOLET[2:], tongues).outline())
    return layer.put(splash(foot, 16, 8, VIOLET[:3], [(8, 1), (40, 0.9), (75, 0.8), (110, 0.9), (145, 0.95), (174, 1)]))


if __name__ == '__main__':
    for draw in (light_bow, normal_bow, heavy_bow, light_staff, normal_staff, heavy_staff):
        strength, weapon = draw.__name__.split('_')
        draw().save(Path(sys.argv[1]) / f'move_{strength}_attack_{weapon}-pixelated-128.webp')
