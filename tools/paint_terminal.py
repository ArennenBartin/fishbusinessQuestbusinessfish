"""Draw Guy's desk's attendance terminal, the boss of Out to Lunch (src/set/attendance.ts).

  python3 tools/paint_terminal.py

Writes public/commute/enemies/attendance-terminal.png: a beige office monitor, crayoned like the
other foes, its green screen reading GUY: PRESENT. Needs Pillow and numpy.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from paint_sprites import OUT, paint  # noqa: E402

HERE = os.path.dirname(__file__)
ENEMIES = os.path.join(HERE, '..', 'public', 'commute', 'enemies')
FONT = os.path.join(HERE, '..', 'public', 'commute', 'fonts', 'yoster.ttf')


def terminal():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    d.rectangle((14, 18, 178, 140), fill=(196, 188, 162, 255))  # the case
    d.rectangle((14, 18, 178, 26), fill=(222, 214, 190, 255))  # its top edge, lit
    d.rectangle((26, 30, 166, 126), fill=(9, 36, 18, 255))  # the screen
    d.rectangle((150, 130, 160, 136), fill=(240, 60, 60, 255))  # power light
    d.rectangle((78, 140, 114, 156), fill=(150, 142, 120, 255))  # neck
    d.rectangle((52, 156, 140, 170), fill=(176, 168, 144, 255))  # foot
    for y in range(34, 124, 6):  # scan lines
        d.line([(28, y), (164, y)], fill=(14, 52, 26, 255), width=1)
    out = paint(img, np.random.default_rng(1200), None, None, 0.0, True)
    d = ImageDraw.Draw(out)
    big, small = ImageFont.truetype(FONT, 22), ImageFont.truetype(FONT, 11)
    green = (88, 255, 128, 255)
    d.text((96, 52), 'GUY:', font=big, fill=green, anchor='mm')
    d.text((96, 78), 'PRESENT', font=big, fill=green, anchor='mm')
    d.text((96, 106), 'ATTENDANCE 100', font=small, fill=(60, 190, 96, 255), anchor='mm')
    d.rectangle((150, 98, 158, 112), fill=green)  # the cursor
    return out


if __name__ == '__main__':
    os.makedirs(ENEMIES, exist_ok=True)
    terminal().save(os.path.join(ENEMIES, 'attendance-terminal.png'), optimize=True)
    print('drew attendance-terminal')
