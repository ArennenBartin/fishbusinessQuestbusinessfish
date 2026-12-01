"""Recolour the existing Crossing drawings for the furniture used by the physics sim.

Run with Pillow installed. Each tile has extruded edges for mipmapping. Its slot is
shared with src/set/propSurfaces.ts; no render or geometry export is needed.
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageColor, ImageOps

ROOT = Path(__file__).resolve().parents[2]
PAPER = Path(__file__).parent / "textures" / "crossing"
CELL, GUTTER = 192, 6
# Drawing, shadow, body, light, clockwise quarter-turns, horizontal loop for a curved surface.
TILES = [
    ("heartwood", "#201621", "#56344c", "#986477", 1, True),   # plum-stained stool
    ("weave", "#3c1c3d", "#995079", "#d29b9f", 1, False),    # cushion
    ("bogwood", "#192b29", "#47806a", "#9aaf78", 0, True),   # three painted legs
    ("awning", "#2a1d32", "#5c395b", "#976785", 0, True),     # pouf upholstery
    ("weave", "#3b2644", "#95607e", "#c99093", 0, True),      # tuft
    ("patina", "#303341", "#69717b", "#b4bbc1", 0, True),     # zinc bin
    ("patina", "#444a56", "#9299a0", "#d4d2be", 0, True),     # rolled lip
    ("patina", "#13181d", "#2a3039", "#525459", 0, False),    # bin interior
    ("planks", "#1d1921", "#543743", "#98654e", 0, False),    # picture frame
    ("heartwood", "#302324", "#795136", "#bd8b5c", 1, False), # bed rails
    ("patina", "#979185", "#c0b9a7", "#d6cfbc", 1, False),   # enamel printer casing
    ("patina", "#a9a297", "#cbc3ae", "#e0dac4", 0, False),   # printer lid
]


def tile(source, shadow, body, light, turns, loop):
    side = CELL - GUTTER * 2
    original = Image.open(PAPER / (source + ".jpg")).convert("RGB").rotate(-90 * turns)
    gray = ImageOps.autocontrast(ImageOps.grayscale(original), cutoff=(3, 2))
    drawing = ImageOps.colorize(gray, shadow, light, mid=body, midpoint=111)
    # Keep the differences between individual crayon strokes after the hue wash.
    chroma = original.convert("YCbCr").split()
    neutral = Image.new("L", original.size, 128)
    tint = Image.merge("YCbCr", (drawing.convert("L"), *[Image.blend(neutral, c, 0.42) for c in chroma[1:]])).convert("RGB")
    drawing = Image.blend(drawing, tint, 0.15)
    if loop:
        # A half-width drawing mirrored back closes exactly at the rear seam.
        half = drawing.resize((side // 2, side), Image.Resampling.LANCZOS)
        drawing = Image.new("RGB", (side, side))
        drawing.paste(half)
        drawing.paste(ImageOps.mirror(half), (side // 2, 0))
    else:
        drawing = drawing.resize((side, side), Image.Resampling.LANCZOS)
    if source == "weave" and not loop:
        # The original stool has an off-centre dark dimple in its pink seat.
        sprite = Image.open(ROOT / "public/commute/props/8-284.png").convert("RGBA")
        r, g, b, a = sprite.split()
        dark = ImageChops.lighter(r, ImageChops.lighter(g, b)).point(lambda c: 255 if c < 42 else 0)
        motif = ImageChops.multiply(dark, a)
        motif = motif.crop((14, 3, 35, 18)).resize((side // 3, side // 3), Image.Resampling.BICUBIC)
        drawing.paste(ImageColor.getrgb(shadow), (side * 3 // 8, side // 4), motif)
    # Replicate the nearest row/column into the gutter so lower mip levels keep each object's hue.
    padded = Image.new("RGB", (CELL, CELL))
    padded.paste(drawing, (GUTTER, GUTTER))
    for x, col in ((0, 0), (CELL - GUTTER, side - 1)):
        padded.paste(drawing.crop((col, 0, col + 1, side)).resize((GUTTER, side)), (x, GUTTER))
    for y, row in ((0, GUTTER), (CELL - GUTTER, CELL - GUTTER - 1)):
        padded.paste(padded.crop((0, row, CELL, row + 1)).resize((CELL, GUTTER)), (0, y))
    return padded


if __name__ == "__main__":
    atlas = Image.new("RGB", (4 * CELL, 3 * CELL))
    for index, settings in enumerate(TILES):
        atlas.paste(tile(*settings), (index % 4 * CELL, index // 4 * CELL))
    atlas.save(ROOT / "public/sets/prop-surfaces.webp", quality=86, method=6)
