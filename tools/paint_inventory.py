"""Draw Room 702's Inventory, the pool plant's boss, in the commute's crayon (docs/bosses.md).

  PYTHONPATH=tools/blender/.pydeps <Blender's python3> tools/paint_inventory.py

Writes public/commute/enemies/inventory-{listing,bed,rocker,painting}.png: battle sprites, 192 px,
drawn facing right and standing on the bottom edge, as the Eye and the Hand are. The listing is
Room 702's card from tools/paint_props.py, up on two legs. Each piece of furniture has a pair of
eyes, so it reads as somebody. Needs Pillow and numpy (Blender's bundled python has numpy).
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from paint_sprites import OUT, paint  # noqa: E402

HERE = os.path.dirname(__file__)
ENEMIES = os.path.join(HERE, '..', 'public', 'commute', 'enemies')
FONT = os.path.join(HERE, '..', 'public', 'commute', 'fonts', 'yoster.ttf')
INK = (40, 26, 36, 255)
WOOD, WOOD_DARK = (150, 92, 48, 255), (96, 56, 30, 255)


def eyes(d, x, y, r=7, gap=20, look=3):
    """A pair of eyes looking right: white, a dark pupil to the front."""
    for cx in (x, x + gap):
        d.ellipse((cx - r, y - r, cx + r, y + r), fill=(250, 246, 236, 255), outline=INK, width=2)
        d.ellipse((cx - r // 2 + look, y - r // 2, cx + r // 2 + look, y + r // 2), fill=INK)


def listing():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    # Two legs and two arms, ink-thin, so it walks.
    d.line([(78, 156), (70, 188)], fill=INK, width=6)
    d.line([(116, 156), (126, 188)], fill=INK, width=6)
    d.line([(36, 104), (14, 126)], fill=INK, width=5)
    d.line([(158, 100), (182, 82)], fill=INK, width=5)
    d.rectangle((36, 8, 158, 160), fill=(150, 104, 40, 255))  # brass frame
    d.rectangle((44, 16, 150, 152), fill=(238, 228, 200, 255))  # card
    out = paint(img, np.random.default_rng(702), None, None, 0.0, True)
    d = ImageDraw.Draw(out)
    big, small = ImageFont.truetype(FONT, 18), ImageFont.truetype(FONT, 10)
    d.text((97, 32), 'ROOM 702', font=big, fill=INK, anchor='mm')
    d.line([(54, 46), (140, 46)], fill=INK, width=2)
    for i, text in enumerate(('1 BED', '1 ROCKING CHAIR', '1 PAINTING', '1 PLANT, POTTED', 'ON THE PORCH')):
        d.text((52, 60 + i * 17), text, font=small, fill=INK, anchor='lm')
    eyes(d, 84, 142, r=6, gap=24)
    return out


def bed():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    d.rectangle((8, 70, 30, 186), fill=WOOD)  # headboard, at the back
    d.ellipse((4, 58, 34, 86), fill=WOOD)
    d.rectangle((166, 112, 184, 186), fill=WOOD)  # footboard, at the front
    d.rectangle((20, 160, 176, 172), fill=WOOD_DARK)  # rail
    d.rectangle((26, 112, 170, 162), fill=(238, 232, 220, 255))  # mattress
    d.rounded_rectangle((30, 96, 82, 122), radius=12, fill=(250, 246, 240, 255))  # pillow
    # A patchwork quilt, turned down.
    patches = [(196, 70, 90, 255), (90, 120, 178, 255), (226, 176, 70, 255), (120, 160, 96, 255)]
    for i, x in enumerate(range(78, 170, 23)):
        d.rectangle((x, 106 + (i % 2) * 3, x + 23, 158), fill=patches[i % 4])
    d.line([(78, 108), (170, 106)], fill=(250, 246, 240, 255), width=5)
    for x in (24, 172):
        d.rectangle((x - 4, 172, x + 4, 188), fill=WOOD_DARK)  # legs
    out = paint(img, np.random.default_rng(7021), None, None, 0.0, True)
    eyes(ImageDraw.Draw(out), 44, 104, r=6, gap=18)
    return out


def rocker():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    # The rockers: a long curve along the floor.
    d.arc((10, 120, 182, 210), 200, 340, fill=WOOD_DARK, width=9)
    for x in (52, 136):
        d.line([(x, 120), (x - 4 if x < 100 else x + 2, 170)], fill=WOOD, width=8)  # legs
    d.polygon([(40, 112), (150, 112), (146, 126), (44, 126)], fill=WOOD)  # seat
    d.rounded_rectangle((52, 100, 146, 116), radius=6, fill=(196, 70, 90, 255))  # cushion
    # The back, leaning back at the rear, slatted.
    d.line([(46, 116), (22, 14)], fill=WOOD, width=10)
    d.line([(70, 112), (48, 12)], fill=WOOD, width=10)
    d.line([(18, 16), (54, 8)], fill=WOOD, width=12)
    for t in (0.3, 0.5, 0.7):
        a = (46 - 24 * t, 116 - 102 * t)
        b = (70 - 22 * t, 112 - 100 * t)
        d.line([a, b], fill=WOOD_DARK, width=5)
    d.line([(60, 70), (150, 74)], fill=WOOD, width=8)  # arm
    d.line([(146, 74), (144, 112)], fill=WOOD, width=7)
    out = paint(img, np.random.default_rng(7022), None, None, 0.0, True)
    eyes(ImageDraw.Draw(out), 28, 40, r=6, gap=17)
    return out


def painting():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    d.rectangle((14, 18, 178, 170), fill=(196, 150, 52, 255))  # gilt frame
    d.rectangle((28, 32, 164, 156), fill=(132, 190, 226, 255))  # noon sky
    d.rectangle((28, 120, 164, 156), fill=(176, 120, 76, 255))  # the porch floor
    for x in range(34, 164, 16):
        d.rectangle((x, 100, x + 6, 124), fill=(246, 240, 226, 255))  # railing posts
    d.rectangle((28, 96, 164, 102), fill=(246, 240, 226, 255))
    d.rectangle((110, 118, 128, 142), fill=(184, 96, 56, 255))  # a pot, empty
    d.polygon([(106, 118), (132, 118), (128, 124), (110, 124)], fill=(150, 72, 40, 255))
    # The sun, straight overhead: always noon up there. It is the eye that glares.
    d.ellipse((74, 40, 118, 84), fill=(255, 224, 90, 255))
    out = paint(img, np.random.default_rng(7023), None, None, 0.0, True)
    d = ImageDraw.Draw(out)
    d.ellipse((86, 52, 106, 72), fill=(250, 246, 236, 255), outline=INK, width=2)
    d.ellipse((96, 56, 106, 68), fill=INK)
    return out


def main():
    os.makedirs(ENEMIES, exist_ok=True)
    for name, draw in (('listing', listing), ('bed', bed), ('rocker', rocker), ('painting', painting)):
        draw().save(os.path.join(ENEMIES, f'inventory-{name}.png'), optimize=True)
        print('drew', name)


if __name__ == '__main__':
    main()
