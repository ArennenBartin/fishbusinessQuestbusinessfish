"""Repaint original RPG Maker character sprites in the commute's crayon look.

Fish, the house residents and the soul were repainted by hand as 192 px crayon sprites. The
tower's residents come from Crimson Moon Tower, whose sprites are 48 and 96 px scribbles; this
gives them the same treatment, frame by frame, so they stand in the 3D sets like Fish does.

  python3 tools/paint_sprites.py <sheet.png> <index> <out.png> [--hue DEG] [--seed N] [--pixel]
  python3 tools/paint_sprites.py --tower <CMT img/characters folder>
  python3 tools/paint_sprites.py --business
  python3 tools/paint_sprites.py --manager <fbq-1 img/characters folder>
  python3 tools/paint_sprites.py --foes

--pixel keeps the sprite's own pixels and lays the crayon over them, which suits CMT's scribbles.
--tower paints every Moon Tower resident (docs/tower-brief.md) into public/commute/characters/tower,
from Crimson Moon Tower's characters (html-classic.itch.zone/html/20524301/img/characters).
--business paints the office staff (docs/business-brief.md) into public/commute/characters/business:
the workers from the commute's own painted resident, the records clerk from his concept painting.
--manager paints fbq-1's manager ($manager.png, in his crescent-moon chair) as office-manager.

index: the character on an 8-character sheet (0-7), or 0 for a single-character ($) sheet.
Writes a 576 x 768 sheet: three frames by four facings (down, left, right, up), 192 px each.
"""
import math
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = 192


def frames(sheet, index):
    """The 12 frames of one character: rows down, left, right, up; columns step, stand, step."""
    w, h = sheet.size
    single = sheet.info.get('single') or (w / h == 0.75)
    if single:
        cw, ch, ox, oy = w, h, 0, 0
    else:
        cw, ch = w // 4, h // 2
        ox, oy = (index % 4) * cw, (index // 4) * ch
    fw, fh = cw // 3, ch // 4
    return [[sheet.crop((ox + c * fw, oy + r * fh, ox + (c + 1) * fw, oy + (r + 1) * fh)) for c in range(3)] for r in range(4)]


def traced(frame, box, scale, size=OUT, bottom=186):
    """Scale a pixel-art frame up smoothly: each colour region's edge is traced, not blocked.
    box: the character's extent over all its frames (source px), so every frame shares a scale."""
    a = np.array(frame.convert('RGBA')).astype(np.float32)
    x0, y0, x1, y1 = box
    a = a[y0:y1, x0:x1]
    h, w = a.shape[:2]
    W, H = max(1, round(w * scale)), max(1, round(h * scale))
    solid = a[..., 3] > 127
    keys = [tuple(int(v) for v in px[:3]) for px in a[solid]]
    palette = sorted(set(keys))
    if not palette:
        return np.zeros((size, size, 3), np.float32), np.zeros((size, size), bool)
    soft = lambda m: np.array(Image.fromarray((m * 255).astype(np.uint8), 'L').resize((W, H), Image.BICUBIC)  # noqa: E731
                              .filter(ImageFilter.GaussianBlur(scale * 0.42))).astype(np.float32) / 255
    stack = []
    for col in palette:
        m = solid & np.all(a[..., :3] == col, axis=-1)
        stack.append(soft(m))
    label = np.argmax(np.stack(stack), 0)
    alpha = soft(solid) > 0.42
    rgb = np.array(palette, np.float32)[label] / 255
    canvas, mask = np.zeros((size, size, 3), np.float32), np.zeros((size, size), bool)
    ox, oy = (size - W) // 2 + round((x0 + x1) / 2 - frame.width / 2) * 0, bottom - H
    sx0, sy0 = max(0, -ox), max(0, -oy)
    dx0, dy0 = max(0, ox), max(0, oy)
    cw, ch = min(W - sx0, size - dx0), min(H - sy0, size - dy0)
    canvas[dy0:dy0 + ch, dx0:dx0 + cw] = rgb[sy0:sy0 + ch, sx0:sx0 + cw]
    mask[dy0:dy0 + ch, dx0:dx0 + cw] = alpha[sy0:sy0 + ch, sx0:sx0 + cw]
    return canvas, mask


def blobs(mask):
    """Connected pieces of a small mask, biggest first (4-neighbour flood fill)."""
    h, w = mask.shape
    seen = np.zeros_like(mask, bool)
    out = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not seen[y, x]:
                stack, pts = [(y, x)], []
                seen[y, x] = True
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                out.append(pts)
    return sorted(out, key=len, reverse=True)


def clean(frame, outline=True):
    """Drop stray specks (bits of the neighbouring character) and turn the scribbled neon
    outline into the body colour it surrounds, so the crayon pass can draw its own edge."""
    a = np.array(frame.convert('RGBA'))
    solid = a[..., 3] > 127
    parts = blobs(solid)
    keep = np.zeros_like(solid)
    for pts in parts:
        if len(pts) >= max(6, len(parts[0]) * 0.04):
            for y, x in pts:
                keep[y, x] = True
    a[~keep] = 0
    solid = keep
    if not outline:
        return Image.fromarray(a, 'RGBA')
    pad = np.pad(solid, 1)
    boundary = solid & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
    rgb = a[..., :3].astype(np.int32)
    keys = rgb[..., 0] * 65536 + rgb[..., 1] * 256 + rgb[..., 2]
    outline = np.zeros_like(solid)
    for k in np.unique(keys[solid]):
        m = solid & (keys == k)
        r, g, b = k // 65536, (k // 256) % 256, k % 256
        bright = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.22
        if bright and (m & boundary).sum() >= 0.75 * m.sum() and m.sum() < 0.45 * solid.sum():
            outline |= m
    # Fill outline pixels from the nearest body pixel, a ring at a time.
    body = solid & ~outline
    if body.sum() > 0:
        for _ in range(4):
            todo = outline & ~body
            if not todo.any():
                break
            grown = body.copy()
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                src = np.roll(np.roll(body, dy, 0), dx, 1)
                take = todo & src & ~grown
                a[take, :3] = np.roll(np.roll(a, dy, 0), dx, 1)[take, :3]
                grown |= take
            body = grown
    return Image.fromarray(a, 'RGBA')


def extent(rows):
    """The character's box over all its frames, in source pixels."""
    boxes = [f.getchannel('A').point(lambda v: 255 if v > 127 else 0).getbbox() for row in rows for f in row]
    boxes = [b for b in boxes if b]
    return (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))


def streaks(shape, rng, angle, length, scale=1.0):
    """Directional noise: crayon grain running one way."""
    h, w = shape
    noise = rng.random((h + 2 * length, w + 2 * length)).astype(np.float32)
    acc = np.zeros_like(noise)
    dx, dy = math.cos(angle), math.sin(angle)
    for i in range(-length, length + 1):
        sx, sy = int(round(i * dx)), int(round(i * dy))
        acc += np.roll(np.roll(noise, sy, 0), sx, 1)
    acc /= 2 * length + 1
    acc = acc[length:length + h, length:length + w]
    return (acc - acc.mean()) / (acc.std() + 1e-6) * scale


def hsv_shift(rgb, deg):
    if not deg:
        return rgb
    img = Image.fromarray(np.clip(rgb * 255, 0, 255).astype(np.uint8), 'RGB').convert('HSV')
    a = np.array(img).astype(np.int16)
    a[..., 0] = (a[..., 0] + int(deg / 360 * 255)) % 256
    return np.array(Image.fromarray(a.astype(np.uint8), 'HSV').convert('RGB')).astype(np.float32) / 255


def blocky(frame):
    """The frame's own pixels, scaled straight up to 192: the scribble's shape exactly."""
    img = frame.convert('RGBA').resize((OUT, OUT), Image.NEAREST)
    a = np.array(img).astype(np.float32) / 255
    return a[..., :3], a[..., 3] > 0.5


def paint(frame, rng, box, scale, hue=0.0, pixel=False):
    rgb, mask = blocky(frame) if pixel else traced(frame, box, scale)
    if not mask.any():
        return Image.new('RGBA', (OUT, OUT))
    rgb = hsv_shift(rgb, hue)
    # Volume: light from the upper left, from how deep inside the shape each point is.
    m8 = Image.fromarray((mask * 255).astype(np.uint8))
    depth = np.array(m8.filter(ImageFilter.GaussianBlur(10))).astype(np.float32) / 255
    gy, gx = np.gradient(np.array(m8.filter(ImageFilter.GaussianBlur(5))).astype(np.float32) / 255)
    lit = np.clip((gx + gy) * 6.0, -1, 1)  # positive on the upper-left edges
    shade = (0.9 + 0.14 * np.clip(depth * 1.6, 0, 1) + 0.08 * lit) if pixel else 0.72 + 0.42 * np.clip(depth * 1.6, 0, 1) + 0.18 * lit
    # Crayon: long grain on the diagonal, a shorter cross grain, colour drifting through it,
    # and paper showing through here and there.
    grain = streaks((OUT, OUT), rng, math.radians(-58), 8, 0.12) + streaks((OUT, OUT), rng, math.radians(30), 3, 0.05)
    tint = np.stack([streaks((OUT, OUT), rng, math.radians(-58), 10, 0.045) for _ in range(3)], -1)
    col = rgb * shade[..., None] * (1 + grain[..., None]) + tint
    paper = rng.random((OUT, OUT)) < 0.03
    col = np.where(paper[..., None], col * 0.55 + 0.45 * np.clip(col * 1.7, 0, 1), col)
    # A soft dark edge, and a light rim where the light catches it.
    inner = np.array(m8.filter(ImageFilter.MinFilter(5))) > 127
    edge = mask & ~inner
    if not pixel:
        col = np.where(edge[..., None], col * 0.6, col)
        rim = mask & inner & ~(np.array(m8.filter(ImageFilter.MinFilter(11))) > 127) & (lit > 0.1)
        col = np.where(rim[..., None], np.clip(col * 1.22 + 0.05, 0, 1), col)
    out = np.dstack([np.clip(col, 0, 1) * 255, mask * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


# The tower's residents: (sheet, character, hue turn, seed) -> name. Monster #2 turns up seven
# times in CMT's tower; each of them gets a colour of their own.
TOWER = {
    'Npc1': ('$npc1.png', 0, 0, 1), 'Npc2': ('$npc2.png', 0, 0, 2), 'Bartender': ('$fnpc2.png', 0, 0, 3),
    'Singer': ('$soul2.png', 0, 0, 4), 'Mouth': ('Monster.png', 0, 0, 5), 'Sheet': ('Monster.png', 4, 0, 6),
    'Girl': ('Monster.png', 2, 0, 7), 'GirlRose': ('Monster.png', 2, 150, 8), 'GirlMoss': ('Monster.png', 2, -70, 9),
    'GirlDusk': ('Monster.png', 2, 60, 10), 'GirlAmber': ('Monster.png', 2, 200, 11), 'GirlPlum': ('Monster.png', 2, 95, 12),
    'GirlSea': ('Monster.png', 2, -30, 13), 'GirlFrost': ('Monster.png', 2, 250, 14), 'Npc2Dusk': ('$npc2.png', 0, 200, 15),
}


def sheet_of(src, index, hue, seed, pixel):
    rng = np.random.default_rng(seed)
    sheet = Image.open(src).convert('RGBA')
    sheet.info['single'] = src.split('/')[-1].startswith('$')
    rows = [[clean(f) for f in row] for row in frames(sheet, index)]
    if pixel:
        out = Image.new('RGBA', (OUT * 3, OUT * 4))
        for r, row in enumerate(frames(sheet, index)):
            for c, f in enumerate(row):
                out.alpha_composite(paint(clean(f, outline=False), rng, None, None, hue, True), (c * OUT, r * OUT))
        return out
    box = extent(rows)
    bw, bh = box[2] - box[0], box[3] - box[1]
    fill = float(sys.argv[sys.argv.index('--fill') + 1]) if '--fill' in sys.argv else 0.78
    scale = min(OUT * fill / bh, OUT * 0.94 / bw)
    out = Image.new('RGBA', (OUT * 3, OUT * 4))
    for r, row in enumerate(rows):
        for c, f in enumerate(row):
            out.alpha_composite(paint(f, rng, box, scale, hue), (c * OUT, r * OUT))
    return out


# --- The business floors ----------------------------------------------------------------------
# fbq-1 draws its office workers as the resident's outline: the commute's painted resident, then,
# drawn round in crayon over a dark body, its eyes left in, the line split red and blue a little
# the way fbq-1's screen splits everything. Name: (line colour, body colour, seed).
WORKERS = {
    'Worker': ('#b4f0c4', '#121a1a', 21),
    'WorkerCream': ('#f4e2b0', '#1c1614', 22),
    'WorkerLilac': ('#d6bcf6', '#17121e', 23),
    'WorkerCoral': ('#f6b4a2', '#1e1214', 24),
}


def rgb01(hexc):
    return np.array([int(hexc[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def outlined(frame, rng, line, body):
    a = np.array(frame.convert('RGBA').resize((OUT, OUT), Image.LANCZOS)).astype(np.float32) / 255
    mask = a[..., 3] > 0.5
    if not mask.any():
        return Image.new('RGBA', (OUT, OUT))
    m8 = Image.fromarray((mask * 255).astype(np.uint8))
    band = mask & ~(np.array(m8.filter(ImageFilter.MinFilter(9))) > 127)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    eyes = mask & (g > 0.45) & (g > r * 1.1) & (g > b * 1.1)
    grain = streaks((OUT, OUT), rng, math.radians(-58), 8, 0.2) + streaks((OUT, OUT), rng, math.radians(30), 3, 0.08)
    col = np.empty((OUT, OUT, 3), np.float32)
    col[:] = rgb01(body)
    col *= 1 + 0.9 * grain[..., None]
    # A few lighter strokes through the body, so it reads as crayon, not a hole.
    strokes = mask & ~band & (streaks((OUT, OUT), rng, math.radians(-58), 14, 1.0) > 1.6)
    col = np.where(strokes[..., None], col * 0.4 + rgb01(line) * 0.3, col)
    col = np.where(band[..., None], rgb01(line) * (1 + 0.8 * grain[..., None]), col)
    col = np.where(eyes[..., None], np.clip(a[..., :3] * 1.15, 0, 1), col)
    alpha = np.where(mask, np.where(band | eyes, 1.0, 0.92), 0.0)
    left, right = np.roll(band, -3, axis=1) & ~mask, np.roll(band, 3, axis=1) & ~mask
    col = np.where(left[..., None], np.array([0.95, 0.22, 0.42]), col)
    col = np.where(right[..., None], np.array([0.25, 0.48, 1.0]), col)
    alpha = np.where(left | right, 0.8, alpha)
    out = np.dstack([np.clip(col, 0, 1) * 255, alpha * 255]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def worker_sheet(src, line, body, seed):
    rng = np.random.default_rng(seed)
    sheet = Image.open(src).convert('RGBA')
    sheet.info['single'] = True
    out = Image.new('RGBA', (OUT * 3, OUT * 4))
    for r, row in enumerate(frames(sheet, 0)):
        for c, f in enumerate(row):
            out.alpha_composite(outlined(f, rng, line, body), (c * OUT, r * OUT))
    return out


# The records clerk (references/art/rooms/fbq-records-desk.png): a round pale head with pen
# scribbled over it, black round glasses, a green suit and a pink tie, typing. He sits behind his
# desk, so he's drawn from the seat up, and the frame stands 1.6 m: the desk hides the rest.
def clerk_frame(step, rng):
    img = Image.new('RGBA', (OUT, OUT))
    d = ImageDraw.Draw(img)
    bob = (0, 1, 0)[step]
    hand = (0, 3, -3)[step]
    green, lapel, pale, ink = (118, 188, 44, 255), (62, 122, 22, 255), (238, 230, 214, 255), (16, 14, 20, 255)
    # Shoulders and jacket, from the seat to the collar.
    d.polygon([(46, 124), (52, 76), (70, 62), (96, 58), (122, 62), (140, 76), (146, 124)], fill=green)
    d.polygon([(82, 62), (96, 92), (110, 62), (104, 60), (96, 76), (88, 60)], fill=lapel)
    d.polygon([(88, 60), (96, 76), (104, 60)], fill=(240, 236, 224, 255))
    d.polygon([(93, 66), (99, 66), (102, 92), (96, 100), (90, 92)], fill=(228, 58, 122, 255))
    # Sleeves down to the keys, his hands on them.
    d.polygon([(50, 82), (40, 116), (58, 118), (66, 90)], fill=green)
    d.polygon([(142, 82), (152, 116), (134, 118), (126, 90)], fill=green)
    d.ellipse((44 + hand, 106, 66 + hand, 120), fill=pale)
    d.ellipse((126 - hand, 106, 148 - hand, 120), fill=pale)
    # The head: big and round, written on.
    hy = 12 + bob
    d.ellipse((60, hy, 132, hy + 56), fill=pale)
    for _ in range(9):
        x0, y0 = rng.integers(70, 120), rng.integers(hy + 6, hy + 24)
        pen = [(214, 40, 90, 255), (60, 70, 200, 255), (40, 150, 90, 255)][rng.integers(0, 3)]
        d.line([(x0, y0), (x0 + rng.integers(-10, 10), y0 + rng.integers(2, 9))], fill=pen, width=2)
    d.ellipse((66, hy + 20, 92, hy + 40), fill=ink)
    d.ellipse((100, hy + 20, 126, hy + 40), fill=ink)
    d.line((92, hy + 28, 100, hy + 28), fill=ink, width=3)
    d.ellipse((71, hy + 23, 77, hy + 28), fill=(120, 130, 160, 255))
    d.ellipse((105, hy + 23, 111, hy + 28), fill=(120, 130, 160, 255))
    d.ellipse((91, hy + 45, 101, hy + 51), fill=(198, 40, 60, 255))
    return img


def clerk_sheet(seed=31):
    rng = np.random.default_rng(seed)
    out = Image.new('RGBA', (OUT * 3, OUT * 4))
    # He doesn't look up from his typing: every facing is the front.
    for r in range(4):
        for c in range(3):
            out.alpha_composite(paint(clerk_frame(c, np.random.default_rng(seed)), rng, None, None, 0.0, True), (c * OUT, r * OUT))
    return out


def battler_portrait(src, seed):
    """A foe's portrait: its battle sprite, pixels kept and crayoned over, on the portraits' dark
    ground, edged in the screen's red and blue split."""
    rng = np.random.default_rng(seed)
    img = Image.open(src).convert('RGBA')
    img = img.crop(img.getchannel('A').point(lambda v: 255 if v > 127 else 0).getbbox())
    side = max(img.size)
    square = Image.new('RGBA', (side, side))
    square.alpha_composite(img, ((side - img.width) // 2, (side - img.height) // 2))
    painted = paint(square.resize((OUT, OUT), Image.NEAREST), rng, None, None, 0.0, True)
    face = painted.resize((268, 268), Image.LANCZOS)
    ground = np.zeros((320, 320, 3), np.float32)
    ground[:] = rgb01('#1c1420')
    ground *= 1 + 0.5 * streaks((320, 320), rng, math.radians(-58), 9, 0.2)[..., None]
    out = Image.fromarray((np.clip(ground, 0, 1) * 255).astype(np.uint8)).convert('RGBA')
    rim = face.getchannel('A').point(lambda v: 255 if v > 127 else 0).filter(ImageFilter.MaxFilter(7))
    for dx, col in ((-5, (242, 56, 108)), (5, (64, 122, 255))):
        ghost = Image.new('RGBA', face.size, col + (0,))
        ghost.putalpha(rim.point(lambda v: 170 if v else 0))
        out.alpha_composite(ghost, (26 + dx, 26))
    out.alpha_composite(face, (26, 26))
    return out.convert('RGB')


def main():
    if '--business' in sys.argv:
        import os
        here = os.path.dirname(__file__)
        dst = os.path.join(here, '..', 'public', 'commute', 'characters', 'business')
        os.makedirs(dst, exist_ok=True)
        src = os.path.join(here, '..', 'public', 'commute', 'characters', 'ResidentNormal.png')
        sheets = {name: worker_sheet(src, line, body, seed) for name, (line, body, seed) in WORKERS.items()}
        sheets['Clerk'] = clerk_sheet()
        for name, sheet in sheets.items():
            sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(os.path.join(dst, name + '.png'), optimize=True)
            print('painted', name)
        return
    if '--foes' in sys.argv:
        # The Eye and the Hand: fbq-1's own battle sprites (public/commute/enemies), as portraits.
        import os
        here = os.path.dirname(__file__)
        dst = os.path.join(here, '..', 'public', 'commute', 'portraits', 'npcs', 'foes')
        os.makedirs(dst, exist_ok=True)
        for i, name in enumerate(('eye', 'hand')):
            battler_portrait(os.path.join(here, '..', 'public', 'commute', 'enemies', name + '.png'), 60 + i).save(os.path.join(dst, name + '.webp'), quality=88)
            print('painted', name)
        return
    if '--manager' in sys.argv:
        import os
        src = os.path.join(sys.argv[sys.argv.index('--manager') + 1], '$manager.png')
        here = os.path.dirname(__file__)
        sheet = sheet_of(src, 0, 0, 50, True)
        dst = os.path.join(here, '..', 'public', 'commute', 'characters', 'business', 'office-manager.png')
        sheet.save(dst, optimize=True)  # RGBA, as every placed resident's own sheet is: a clean cutout.
        print('painted office-manager')
        return
    if '--tower' in sys.argv:
        import os
        src = sys.argv[sys.argv.index('--tower') + 1]
        dst = os.path.join(os.path.dirname(__file__), '..', 'public', 'commute', 'characters', 'tower')
        os.makedirs(dst, exist_ok=True)
        for name, (file, index, hue, seed) in TOWER.items():
            # A 256-colour palette keeps the crayon and loses two thirds of the file.
            sheet = sheet_of(os.path.join(src, file), index, hue, seed, True)
            sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.FLOYDSTEINBERG).save(os.path.join(dst, name + '.png'), optimize=True)
            print('painted', name)
        return
    src, index, dst = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    hue = float(sys.argv[sys.argv.index('--hue') + 1]) if '--hue' in sys.argv else 0.0
    seed = int(sys.argv[sys.argv.index('--seed') + 1]) if '--seed' in sys.argv else 7
    sheet_of(src, index, hue, seed, '--pixel' in sys.argv).save(dst, optimize=True)
    print('painted', dst)


if __name__ == '__main__':
    main()
