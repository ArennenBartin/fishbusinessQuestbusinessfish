"""Draw props in the commute's crayon: the pool plant's standees, and stand-ins for RPG Maker's.

  python3 tools/paint_props.py [poolplant] [listing] [vending] [bed] [balloon] [printer]   (default: all)

poolplant and listing are the standees the pool plant's case adds (docs/cases.md): public/commute/
props/poolplant.png (the plant from Room 702, in its pot, wearing a swim ring) and listing.png (Room
702's listing, framed by its door). Both are 192 px drawings; their prop specs (src/set/room.ts) say
how many pixels make a tile.

bed, balloon and printer replace pictures fbq-1 took from RPG Maker's own (docs/asset-audit.md):
props/8-745.png (the bed's top), system/Balloon.png (the bubbles over heads) and characters/
_Chest.png (the printer desk, without RPG Maker's chests). Needs Pillow and numpy.
"""
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(__file__))
from paint_sprites import OUT, paint  # noqa: E402

HERE = os.path.dirname(__file__)
PROPS = os.path.join(HERE, '..', 'public', 'commute', 'props')
FONT = os.path.join(HERE, '..', 'public', 'commute', 'fonts', 'yoster.ttf')


def leaf(d, base, angle, length, width, fill, rib):
    """A broad leaf from base, pointing at angle (degrees, 0 = up), as a polygon."""
    a = math.radians(angle)
    ux, uy = math.sin(a), -math.cos(a)
    px, py = -uy, ux
    pts = []
    for i in range(13):
        t = i / 12
        w = width * math.sin(math.pi * t) ** 0.8
        pts.append((base[0] + ux * length * t + px * w, base[1] + uy * length * t + py * w))
    for i in range(12, -1, -1):
        t = i / 12
        w = width * math.sin(math.pi * t) ** 0.8
        pts.append((base[0] + ux * length * t - px * w * 0.85, base[1] + uy * length * t - py * w * 0.85))
    d.polygon(pts, fill=fill)
    d.line([base, (base[0] + ux * length * 0.92, base[1] + uy * length * 0.92)], fill=rib, width=3)
    # A notch or two, monstera-fashion.
    for t in (0.45, 0.7):
        c = (base[0] + ux * length * t + px * width * 0.55, base[1] + uy * length * t + py * width * 0.55)
        d.line([c, (c[0] + px * width * 0.6, c[1] + py * width * 0.6)], fill=(0, 0, 0, 0), width=4)


def ring_arc(d, box, start, end, segments=10):
    """Half of a swim ring seen from above: pink and white segments."""
    x0, y0, x1, y1 = box
    step = (end - start) / segments
    for i in range(segments):
        col = (238, 74, 132, 255) if i % 2 == 0 else (248, 236, 228, 255)
        d.arc(box, start + i * step, start + (i + 1) * step + 1, fill=col, width=17)
    d.arc((x0 - 2, y0 - 2, x1 + 2, y1 + 2), start, end, fill=(120, 20, 60, 255), width=2)


def pool_plant():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    ring = (22, 128, 170, 176)
    ring_arc(d, ring, 180, 360)  # the back of the ring, behind the pot
    # The pot: terracotta, a tag stuck in it.
    d.polygon([(52, 112), (140, 112), (128, 186), (64, 186)], fill=(196, 92, 52, 255))
    d.rectangle((46, 104, 146, 118), fill=(214, 112, 64, 255))
    d.line([(58, 136), (134, 136)], fill=(150, 64, 36, 255), width=3)
    d.ellipse((54, 100, 138, 112), fill=(52, 30, 24, 255))  # soil
    # Leaves fanning up out of it, darkest at the back.
    for base, ang, ln, w, fill in (
        ((92, 106), -48, 82, 24, (36, 108, 52, 255)), ((100, 106), 44, 86, 24, (36, 108, 52, 255)),
        ((96, 108), -14, 96, 26, (58, 146, 64, 255)), ((96, 108), 20, 92, 26, (58, 146, 64, 255)),
        ((90, 108), -72, 64, 20, (76, 168, 74, 255)), ((102, 108), 70, 62, 20, (76, 168, 74, 255)),
        ((96, 110), 2, 70, 22, (96, 186, 82, 255)),
    ):
        leaf(d, base, ang, ln, w, fill, (24, 70, 34, 255))
    d.rectangle((118, 96, 132, 112), fill=(246, 242, 226, 255))  # the tag: ROOM 702
    d.line([(125, 112), (125, 120)], fill=(246, 242, 226, 255), width=2)
    ring_arc(d, ring, 0, 180)  # the front of the ring
    return paint(img, np.random.default_rng(61), None, None, 0.0, True)


def listing():
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    d.rectangle((26, 6, 166, 186), fill=(150, 104, 40, 255))  # brass frame
    d.rectangle((34, 14, 158, 178), fill=(238, 228, 200, 255))  # card
    out = paint(img, np.random.default_rng(62), None, None, 0.0, True)
    d = ImageDraw.Draw(out)
    big, small = ImageFont.truetype(FONT, 22), ImageFont.truetype(FONT, 11)
    ink = (40, 26, 36, 255)
    d.text((96, 34), 'ROOM 702', font=big, fill=ink, anchor='mm')
    d.line([(46, 50), (146, 50)], fill=ink, width=2)
    for i, text in enumerate(('1 BED', '1 ROCKING CHAIR', '1 PAINTING', '1 PLANT, POTTED')):
        d.text((42, 66 + i * 22), text, font=small, fill=ink, anchor='lm')
    d.text((42, 66 + 4 * 22), 'ON THE PORCH', font=small, fill=ink, anchor='lm')
    return out


# What the Forms machine sells, in its window: the colour of each packet (src/set/vending.ts).
PACKETS = (('MED-5', (214, 52, 70)), ('MED-p', (70, 176, 92)), ('DEF-a2', (62, 110, 214)),
           ('DEF-b2', (120, 84, 210)), ('ART-f', (236, 128, 36)))


def vending():
    """The Forms machine's front: a sign, a lit window of Form packets on coils, a slot and a tray.
    Crayoned in two squares (the painter works in 192 px squares), joined on a shelf."""
    w, h = OUT, OUT * 2
    img = Image.new('RGBA', (w, h))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, w - 1, h - 1), fill=(22, 14, 30, 255))  # the cabinet's dark edge
    d.rectangle((8, 8, w - 9, h - 9), fill=(28, 104, 108, 255))  # teal body
    d.rectangle((16, 14, w - 17, 58), fill=(214, 40, 120, 255))  # the sign
    d.rectangle((16, 68, 150, 268), fill=(14, 22, 58, 255))  # the window
    rng = np.random.default_rng(7)
    for row in range(4):
        y = 80 + row * 47
        d.rectangle((18, y + 33, 148, y + 37), fill=(160, 150, 130, 255))  # a shelf
        for col in range(3):
            name, rgb = PACKETS[(row * 3 + col) % len(PACKETS)]
            x = 24 + col * 42
            jitter = int(rng.integers(-2, 3))
            d.rectangle((x, y + jitter, x + 32, y + 30), fill=rgb + (255,))
            d.rectangle((x + 4, y + 4 + jitter, x + 28, y + 12 + jitter), fill=(240, 232, 210, 255))
            for k in range(4):  # the coil it sits on
                d.arc((x + 2 + k * 7, y + 30, x + 10 + k * 7, y + 36), 0, 180, fill=(210, 210, 220, 255), width=2)
    d.rectangle((158, 72, 178, 150), fill=(18, 40, 44, 255))  # keypad panel
    for r in range(4):
        for c in range(2):
            d.rectangle((161 + c * 9, 76 + r * 12, 167 + c * 9, 84 + r * 12), fill=(220, 214, 190, 255))
    d.rectangle((163, 160, 173, 190), fill=(10, 10, 14, 255))  # the coin slot
    d.rectangle((24, 300, 168, 352), fill=(10, 8, 16, 255))  # the tray
    d.rectangle((30, 306, 162, 316), fill=(52, 46, 58, 255))
    top = paint(img.crop((0, 0, w, OUT)), np.random.default_rng(81), None, None, 0.0, True)
    bottom = paint(img.crop((0, OUT, w, h)), np.random.default_rng(82), None, None, 0.0, True)
    out = Image.new('RGBA', (w, h))
    out.paste(top, (0, 0))
    out.paste(bottom, (0, OUT))
    d = ImageDraw.Draw(out)
    big, small, tiny = ImageFont.truetype(FONT, 30), ImageFont.truetype(FONT, 12), ImageFont.truetype(FONT, 9)
    cream, ink = (250, 238, 214, 255), (30, 20, 36, 255)
    d.text((w // 2, 36), 'FORMS', font=big, fill=cream, anchor='mm')
    for row in range(4):
        y = 80 + row * 47
        for col in range(3):
            name, _ = PACKETS[(row * 3 + col) % len(PACKETS)]
            d.text((24 + col * 42 + 16, y + 8), name, font=tiny, fill=ink, anchor='mm')
    d.text((168, 200), '$', font=small, fill=cream, anchor='mm')
    d.text((96, 286), 'EXACT ACCOUNTS ONLY', font=tiny, fill=cream, anchor='mm')
    d.text((96, 334), 'PUSH', font=small, fill=(150, 140, 150, 255), anchor='mm')
    return out


# --- Stand-ins for RPG Maker's own pictures (docs/asset-audit.md) ---------------------------------
# fbq-1's beds, the bubbles over heads and the chests beside its printer desk were RPG Maker's, which
# may ship only in games made with RPG Maker. These are drawn fresh, at the same size and layout, so
# the code that reads them doesn't change.

def bed():
    """The house bed, seen from above (props/8-745.png, 48 x 96): it's the bed box's top face
    (src/set/view.ts). A wooden frame, a pillow at the head, a plum blanket with a fish drawn on it."""
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    # Drawn 96 x 192 in the middle of the frame: half scale of what's kept, then cut out and shrunk.
    d.rounded_rectangle((48, 0, 143, 191), 10, fill=(170, 124, 66, 255))  # frame, the box's own tan
    d.rounded_rectangle((56, 8, 135, 183), 8, fill=(236, 226, 196, 255))  # mattress
    d.rounded_rectangle((64, 16, 127, 50), 12, fill=(196, 178, 236, 255))  # pillow
    d.line([(74, 33), (117, 31)], fill=(150, 128, 204, 255), width=3)
    d.polygon([(54, 72), (137, 66), (139, 186), (52, 186)], fill=(150, 40, 112, 255))  # blanket
    d.polygon([(54, 72), (137, 66), (138, 82), (54, 88)], fill=(232, 120, 186, 255))  # its folded hem
    # The fish: body, tail and an eye, scrawled in teal.
    teal = (78, 214, 200, 255)
    d.ellipse((66, 112, 116, 140), outline=teal, width=4)
    d.polygon([(116, 126), (132, 112), (130, 142)], outline=teal, width=4)
    d.ellipse((76, 120, 84, 128), fill=teal)
    d.arc((86, 118, 106, 134), 200, 330, fill=teal, width=3)
    out = paint(img, np.random.default_rng(63), None, None, 0.0, True)
    return out.crop((48, 0, 144, 192)).resize((48, 96), Image.LANCZOS)


INK = (58, 36, 92, 255)
BALLOON_ICONS = ('exclaim', 'question', 'note', 'heart', 'anger', 'sweat', 'scribble', 'dots', 'bulb', 'zzz')


def bubble(d, s=1.0):
    """A speech bubble with its tail at the lower left, scaled about the tail's tip."""
    def p(x, y):
        return (52 + (x - 52) * s, 182 + (y - 182) * s)
    d.polygon([p(56, 130), p(86, 134), p(52, 182)], fill=INK)
    d.rounded_rectangle((*p(14, 12), *p(178, 142)), 44 * s, fill=INK)
    d.rounded_rectangle((*p(22, 20), *p(170, 134)), 38 * s, fill=(252, 248, 236, 255))
    d.polygon([p(62, 128), p(80, 130), p(56, 168)], fill=(252, 248, 236, 255))


def icon(d, kind, frame, rng):
    """One of RPG Maker's ten balloon meanings, in crayon, at animation frame 1-7."""
    cx, cy = 96 + rng.integers(-2, 3), 76 + rng.integers(-2, 3)
    grow = min(1.0, 0.55 + 0.25 * frame)
    if kind == 'exclaim':
        h = 44 * grow
        d.polygon([(cx - 11, cy - h), (cx + 11, cy - h), (cx + 5, cy + 18), (cx - 5, cy + 18)], fill=(240, 96, 36, 255))
        d.ellipse((cx - 9, cy + 26, cx + 9, cy + 44), fill=(240, 96, 36, 255))
    elif kind == 'question':
        r = 26 * grow
        d.arc((cx - r, cy - 46, cx + r, cy - 46 + 2 * r), 180, 400, fill=(52, 108, 232, 255), width=12)
        d.line([(cx + 4, cy - 46 + 2 * r - 6), (cx, cy + 22)], fill=(52, 108, 232, 255), width=12)
        d.ellipse((cx - 8, cy + 28, cx + 8, cy + 44), fill=(52, 108, 232, 255))
    elif kind == 'note':
        bob = (0, -6, 0, 6)[frame % 4]
        d.ellipse((cx - 30, cy + 14 + bob, cx, cy + 38 + bob), fill=INK)
        d.line([(cx - 3, cy + 26 + bob), (cx - 3, cy - 40 + bob)], fill=INK, width=8)
        d.line([(cx - 3, cy - 40 + bob), (cx + 26, cy - 22 + bob)], fill=INK, width=9)
    elif kind == 'heart':
        r = 22 * (grow + (0.12 if frame % 2 else 0))
        pink = (240, 96, 168, 255)
        d.ellipse((cx - 2 * r, cy - r * 1.4, cx, cy + r * 0.6), fill=pink)
        d.ellipse((cx, cy - r * 1.4, cx + 2 * r, cy + r * 0.6), fill=pink)
        d.polygon([(cx - 2 * r + 2, cy - r * 0.2), (cx + 2 * r - 2, cy - r * 0.2), (cx, cy + r * 1.9)], fill=pink)
    elif kind == 'anger':
        r = 34 * (grow + (0.1 if frame % 2 else 0))
        for ax, ay in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            x0, y0 = cx + ax * r * 0.25, cy + ay * r * 0.25
            d.arc((x0 - r * 0.7 + ax * r * 0.45, y0 - r * 0.7 + ay * r * 0.45, x0 + r * 0.7 + ax * r * 0.45, y0 + r * 0.7 + ay * r * 0.45),
                  {(-1, -1): 0, (1, -1): 90, (1, 1): 180, (-1, 1): 270}[(ax, ay)], {(-1, -1): 90, (1, -1): 180, (1, 1): 270, (-1, 1): 360}[(ax, ay)],
                  fill=(220, 36, 52, 255), width=11)
    elif kind == 'sweat':
        drip = 4 * frame
        blue = (64, 176, 240, 255)
        d.polygon([(cx + 18, cy - 40 + drip), (cx + 4, cy - 4 + drip), (cx + 32, cy - 4 + drip)], fill=blue)
        d.ellipse((cx + 3, cy - 18 + drip, cx + 33, cy + 12 + drip), fill=blue)
    elif kind == 'scribble':
        pts = [(cx + 38 * math.cos(t) * (0.5 + 0.5 * math.sin(t * 2.3 + frame)), cy + 30 * math.sin(t * 1.7) * (0.6 + 0.4 * math.cos(t)))
               for t in np.linspace(0, 6 * math.pi, 60)]
        d.line(pts, fill=(110, 104, 118, 255), width=6, joint='curve')
    elif kind == 'dots':
        for i in range(min(3, (frame + 1) // 2)):
            d.ellipse((cx - 44 + i * 34, cy + 2, cx - 26 + i * 34, cy + 20), fill=INK)
    elif kind == 'bulb':
        lit = frame >= 3
        if lit:
            for a in range(0, 360, 45):
                t = math.radians(a)
                d.line([(cx + 40 * math.cos(t), cy - 10 + 40 * math.sin(t)), (cx + 52 * math.cos(t), cy - 10 + 52 * math.sin(t))],
                       fill=(250, 210, 40, 255), width=6)
        d.ellipse((cx - 26, cy - 40, cx + 26, cy + 12), fill=(252, 226, 60, 255) if lit else (214, 210, 196, 255))
        d.rectangle((cx - 13, cy + 8, cx + 13, cy + 30), fill=(150, 150, 160, 255))
        d.line([(cx - 13, cy + 18), (cx + 13, cy + 18)], fill=INK, width=4)
    elif kind == 'zzz':
        for i in range(min(3, 1 + frame // 2)):
            s = 14 + 6 * i
            x0, y0 = cx - 40 + i * 30, cy + 22 - i * 26
            d.line([(x0, y0), (x0 + s, y0), (x0, y0 + s), (x0 + s, y0 + s)], fill=(64, 120, 232, 255), width=7)


def balloons():
    """system/Balloon.png: ten rows of eight 48 px frames (src/commute/scene.ts reads row * 8 + frame).
    Frame 0 is the bubble popping up; the icon grows in over the next two and then wobbles."""
    sheet = Image.new('RGBA', (8 * 48, 15 * 48))
    for row, kind in enumerate(BALLOON_ICONS):
        for frame in range(8):
            rng = np.random.default_rng(70 + row * 8 + frame)
            img = Image.new('RGBA', (OUT, OUT))
            d = ImageDraw.Draw(img)
            bubble(d, 0.7 if frame == 0 else 1.0)
            if frame:
                icon(d, kind, frame, rng)
            cell = paint(img, rng, None, None, 0.0, True).resize((48, 48), Image.LANCZOS)
            sheet.alpha_composite(cell, (frame * 48, row * 48))
    return sheet


def printer_frame(on, step, rng):
    """The printer desk, one 48 px frame drawn at 192: a wooden desk, a monitor, a keyboard and a
    printer with a sheet in it."""
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    d.rectangle((14, 160, 34, 190), fill=(74, 44, 30, 255))  # legs
    d.rectangle((158, 160, 178, 190), fill=(74, 44, 30, 255))
    d.rectangle((6, 96, 186, 146), fill=(198, 150, 82, 255))  # desk top
    d.rectangle((6, 146, 186, 166), fill=(142, 96, 52, 255))  # its front edge
    d.line([(20, 118), (90, 114), (170, 120)], fill=(170, 120, 62, 255), width=3)  # grain
    d.rectangle((62, 86, 82, 102), fill=(196, 190, 170, 255))  # monitor stand
    d.rounded_rectangle((22, 8, 120, 90), 8, fill=(232, 226, 204, 255))  # monitor
    screen = (36, 20, 106, 76)
    d.rectangle(screen, fill=(74, 206, 190, 255) if on else (22, 18, 30, 255))
    if on:  # some figures on the screen, a line or two moving each frame
        for i in range(5):
            y = 28 + i * 9
            w = 16 + int(rng.integers(8, 44)) if (i + step) % 3 else 52
            d.line([(42, y), (42 + w, y)], fill=(18, 92, 84, 255), width=3)
    d.rounded_rectangle((30, 104, 114, 126), 4, fill=(214, 212, 202, 255))  # keyboard
    for r in range(2):
        for c in range(7):
            d.rectangle((36 + c * 11, 108 + r * 9, 42 + c * 11, 113 + r * 9), fill=(150, 146, 140, 255))
    d.rectangle((134, 30, 172, 62), fill=(250, 248, 240, 255))  # the sheet
    for y in (38, 46, 54):
        d.line([(140, y), (166, y)], fill=(120, 120, 140, 255), width=2)
    d.rounded_rectangle((124, 56, 182, 100), 6, fill=(222, 220, 214, 255))  # printer
    d.rectangle((132, 58, 174, 64), fill=(60, 58, 70, 255))
    d.ellipse((166, 84, 174, 92), fill=(80, 240, 110, 255) if on else (60, 80, 60, 255))
    return img


def printer():
    """characters/_Chest.png: the printer desk. fbq-1 used RPG Maker's chest sheet with RPG Maker's
    computer pasted in as its first character; this draws that character fresh and leaves the rest of
    the sheet empty (only the first is read). Rows 0-2 have the screen on, row 3 off, as before."""
    sheet = Image.new('RGBA', (576, 384))
    for row in range(4):
        for col in range(3):
            rng = np.random.default_rng(90 + row * 3 + col)
            cell = paint(printer_frame(row < 3, col, rng), rng, None, None, 0.0, True)
            sheet.alpha_composite(cell.resize((48, 48), Image.LANCZOS), (col * 48, row * 48))
    return sheet


# name: (drawing, folder, file, palette). A 256-colour palette keeps the crayon of a sheet of many
# small frames at a third of the size.
TARGETS = {
    'poolplant': (pool_plant, PROPS, 'poolplant.png', False),
    'listing': (listing, PROPS, 'listing.png', False),
    'vending': (vending, PROPS, 'vending.png', False),
    'bed': (bed, PROPS, '8-745.png', False),
    'balloon': (balloons, os.path.join(HERE, '..', 'public', 'commute', 'system'), 'Balloon.png', True),
    'printer': (printer, os.path.join(HERE, '..', 'public', 'commute', 'characters'), '_Chest.png', True),
}


def main():
    for name in sys.argv[1:] or TARGETS:
        draw, folder, file, palette = TARGETS[name]
        os.makedirs(folder, exist_ok=True)
        img = draw()
        if palette:
            img = img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG)
        img.save(os.path.join(folder, file), optimize=True)
        print('drew', name)


if __name__ == '__main__':
    main()
