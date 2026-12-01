"""Inside a fish-dome house: the curved shell seen cut away toward the camera, and what hangs
on it (ribs, round windows, sconces). Shared by every interior script."""
import math

import fbqlib as L


# --- A dome seen from inside -------------------------------------------------------------------
class Dome:
    """The inside of a fish-dome: a rounded-square footprint open to the south (the camera's
    side), whose wall leans in as it rises. Game units, floor at y=0."""

    def __init__(self, cx, front, a, b, lean=7.0, n=4.0):
        self.cx, self.front, self.a, self.b, self.lean, self.n = cx, front, a, b, lean, n

    def foot(self, t):
        """Footprint point: t=0 is the front-left corner, 0.5 the back middle, 1 front-right."""
        th = math.pi * (1 - t)
        c, s = math.cos(th), math.sin(th)
        e = 2 / self.n
        return (self.cx + self.a * math.copysign(abs(c) ** e, c), self.front - self.b * abs(s) ** e)

    def at(self, t, y):
        x, z = self.foot(t)
        k = math.sqrt(max(0.0, 1 - (y / self.lean) ** 2))
        return (self.cx + (x - self.cx) * k, y, self.front + (z - self.front) * k)

    def wall_z(self, x):
        """How far north the wall stands at floor level, at a given x."""
        u = min(1.0, abs(x - self.cx) / self.a)
        return self.front - self.b * (1 - u ** self.n) ** (1 / self.n)

    def wall_x(self, z, side):
        """Where the side wall stands at floor level, at a given z. side: -1 west, 1 east."""
        v = min(1.0, max(0.0, (self.front - z) / self.b))
        return self.cx + side * self.a * (1 - v ** self.n) ** (1 / self.n)

    def shell(self, name, rows, mats, seg=48):
        """The wall as one mesh. rows: heights; mats: one material per band between rows."""
        bm = L.bmesh.new()
        grid = [[bm.verts.new(L.B(*self.at(i / seg, y))) for i in range(seg + 1)] for y in rows]
        # Unroll the shell along its floor perimeter so the wall covering continues through
        # both rear corners. Store metres; the material chooses the size of its repeat.
        layer = bm.loops.layers.uv.new('ShellMetres')
        arcs = [0.0]
        for i in range(seg):
            arcs.append(arcs[-1] + math.dist(self.foot(i / seg), self.foot((i + 1) / seg)))
        inside = L.B(self.cx, 1.5, self.front - self.b * 0.4)
        for j in range(len(rows) - 1):
            for i in range(seg):
                f = bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
                for loop, index, height in zip(f.loops, (i, i+1, i+1, i), (rows[j], rows[j], rows[j+1], rows[j+1])):
                    loop[layer].uv = arcs[index], height
                f.material_index = j
                f.normal_update()
                if f.normal.dot(inside - f.calc_center_median()) < 0:
                    f.normal_flip()
        return L.mesh_obj(name, bm, mats)

    def rim(self, name, y, width, mat, seg=48):
        """The cut top edge of the wall, where you can see how thick the shell is."""
        bm = L.bmesh.new()
        inner = [self.at(i / seg, y) for i in range(seg + 1)]
        outer = []
        for i, (x, yy, z) in enumerate(inner):
            dx, dz = x - self.cx, z - self.front
            ln = math.hypot(dx, dz) or 1
            outer.append((x + dx / ln * width, yy, z + dz / ln * width))
        vi = [bm.verts.new(L.B(*p)) for p in inner]
        vo = [bm.verts.new(L.B(*p)) for p in outer]
        for i in range(seg):
            f = bm.faces.new([vi[i], vo[i], vo[i + 1], vi[i + 1]])
            f.normal_update()
            if f.normal.z < 0:
                f.normal_flip()
        return L.mesh_obj(name, bm, mat)

    def outline(self, seg=48):
        return [self.foot(i / seg) for i in range(seg + 1)]

    def colliders(self, S, H, step=0.4):
        """The curved wall as boxes: a back slab, and stair-stepped slabs down each side."""
        back = self.front - self.b
        S.solid('wall-n', (-1, 0, -1), (self.cx * 2 + 1, H, back))
        z = back
        i = 0
        while z < self.front:
            z1 = min(self.front, z + step)
            S.solid(f'wall-w{i}', (-1, 0, z), (self.wall_x(z, -1), H, z1))
            S.solid(f'wall-e{i}', (self.wall_x(z, 1), 0, z), (self.cx * 2 + 1, H, z1))
            z, i = z1, i + 1


def ribs(name, dome, ts, y0, y1, r, mat, steps=6):
    """Pale ribs up the inside of the shell: the house is a fish, and you are inside it."""
    parts = []
    for k, t in enumerate(ts):
        pts = [dome.at(t, y0 + (y1 - y0) * i / steps) for i in range(steps + 1)]
        # Stand a little proud of the wall, toward the middle of the room.
        pts = [(x + (dome.cx - x) * 0.02, y, z + (dome.front - z) * 0.02) for x, y, z in pts]
        for i in range(steps):
            parts.append(L.beam(f'{name}{k}_{i}', pts[i], pts[i + 1], r, mat))
    return parts


def wall_t(dome, x, y):
    """Where along the wall (t) it stands at a given x and height."""
    lo, hi = 0.0, 1.0
    for _ in range(40):  # x along the wall grows with t.
        mid = (lo + hi) / 2
        if dome.at(mid, y)[0] < x:
            lo = mid
        else:
            hi = mid
    return (lo + hi) / 2


def wall_point(dome, x, y, off=0.04):
    """A point on the wall's face at a given x and height, standing off it along its normal."""
    t = wall_t(dome, x, y)
    p, n = dome.at(t, y), wall_normal(dome, t, y)
    return tuple(p[i] + n[i] * off for i in range(3))


def wall_normal(dome, t, y):
    """The wall's face direction (into the room), leaning down where the wall leans in."""
    a, b, c = dome.at(t, y), dome.at(min(1, t + 0.002), y), dome.at(t, y + 0.01)
    u = [b[i] - a[i] for i in range(3)]
    v = [c[i] - a[i] for i in range(3)]
    n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    ln = math.sqrt(sum(k * k for k in n)) or 1
    n = [k / ln for k in n]
    toward = (dome.cx - a[0], 0, dome.front - dome.b * 0.35 - a[2])
    if sum(n[i] * toward[i] for i in range(3)) < 0:
        n = [-k for k in n]
    return tuple(n)


def facing_in(dome, p):
    """The direction from a wall point toward the middle of the room, flat."""
    dx, dz = dome.cx - p[0], (dome.front - dome.b * 0.35) - p[2]
    ln = math.hypot(dx, dz) or 1
    return (dx / ln, 0, dz / ln)


def window(name, dome, x, y, r, glass, frame, cross=True):
    """A round window set into the shell, with a wooden frame and a cross of mullions."""
    t = wall_t(dome, x, y)
    face = wall_normal(dome, t, y)
    c = wall_point(dome, x, y, 0.03)
    o = tuple(c[i] + face[i] * 0.03 for i in range(3))
    parts = [L.disc(f'{name}_Glass', c, r, glass, facing=face, seg=24),
             L.torus(f'{name}_Frame', o, r, 0.07, frame, facing=face)]
    if cross:
        side = (face[2], 0, -face[0])
        sl = math.hypot(side[0], side[2]) or 1
        side = (side[0] / sl, 0, side[2] / sl)
        up = (face[1] * side[2] - face[2] * side[1], face[2] * side[0] - face[0] * side[2], face[0] * side[1] - face[1] * side[0])
        if up[1] < 0:
            up = tuple(-k for k in up)
        parts.append(L.beam(f'{name}_MullV', tuple(o[i] - up[i] * r for i in range(3)), tuple(o[i] + up[i] * r for i in range(3)), 0.03, frame))
        parts.append(L.beam(f'{name}_MullH', tuple(o[i] - side[i] * r for i in range(3)), tuple(o[i] + side[i] * r for i in range(3)), 0.03, frame))
    return parts


def sconce(name, dome, x, y, brass, flame):
    c = wall_point(dome, x, y, 0.0)
    face = facing_in(dome, c)
    tip = (c[0] + face[0] * 0.28, c[1] - 0.05, c[2] + face[2] * 0.28)
    parts = [L.beam(f'{name}_Arm', c, tip, 0.03, brass),
             L.cylinder(f'{name}_Cup', (tip[0], tip[1] - 0.06, tip[2]), 0.09, 0.08, brass, verts=10),
             L.blob(f'{name}_Flame', (tip[0], tip[1] + 0.1, tip[2]), (0.08, 0.13, 0.08), flame)]
    L.lamp_light(f'LGT_{name}', (tip[0] + face[0] * 0.15, tip[1] + 0.25, tip[2] + face[2] * 0.15), '#ffb860', 55.0, 0.2)
    return parts
