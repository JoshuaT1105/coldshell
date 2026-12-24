"""Coastline for the globe: a signed distance field, so the shore stays sharp at any zoom.

Input (both Natural Earth 1:50m, public domain):
  land-50m.json          from the npm package world-atlas 2.0.2 (TopoJSON of ne_50m_land)
  ne_50m_lakes.geojson   from github.com/nvkelso/natural-earth-vector
Output: coast.png, 2048 x 1024, 8-bit grey, equirectangular, first row = 90 N, first column = 180 W.
  value = 128 + 5 * distance to the shore in texels (positive on land), clipped.

usage: python coastline.py land-50m.json ne_50m_lakes.geojson coast.png
"""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt

W, H, K = 2048, 1024, 4
topo = json.load(open(sys.argv[1]))
sx, sy = topo["transform"]["scale"]; tx, ty = topo["transform"]["translate"]
arcs = []
for a in topo["arcs"]:
    p = np.cumsum(np.array(a, float), axis=0)
    arcs.append(p * [sx, sy] + [tx, ty])
def ring(ix):
    parts = []
    for i in ix:
        a = arcs[i] if i >= 0 else arcs[~i][::-1]
        parts.append(a if not parts else a[1:])
    return np.concatenate(parts)
def polygons(g):
    if g["type"] == "GeometryCollection":
        for q in g["geometries"]: yield from polygons(q)
    elif g["type"] == "Polygon": yield [ring(r) for r in g["arcs"]]
    elif g["type"] == "MultiPolygon":
        for p in g["arcs"]: yield [ring(r) for r in p]
def unwrap(r):
    """Rings that cross the date line jump by 360 degrees; undo the jumps. A ring round the pole is closed along 90 S."""
    x = np.degrees(np.unwrap(np.radians(r[:, 0]))); y = r[:, 1]
    if abs(x[-1] - x[0]) > 180:
        x = np.concatenate([x, [x[-1], x[0]]]); y = np.concatenate([y, [-90, -90]])
    return x, y
def draw(im, polys, fill):
    for p in polys:
        hole = Image.new("1", im.size, 0); d = ImageDraw.Draw(hole)
        for n, r in enumerate(p):
            x, y = unwrap(r)
            for shift in (-360, 0, 360):
                if x.min() + shift > 180 or x.max() + shift < -180: continue
                d.polygon(list(zip((x + shift + 180) / 360 * W * K, (90 - y) / 180 * H * K)), fill=1 if n == 0 else 0)
        im.paste(fill, mask=hole)
def km2(r):
    x, y = np.radians(r[:, 0]), np.radians(r[:, 1])
    return 6371**2 * abs(np.sum((np.roll(x, -1) - x) * (np.sin(y) + np.sin(np.roll(y, -1))))) / 2
im = Image.new("1", (W * K, H * K), 0)
draw(im, polygons(topo["objects"]["land"]), 1)
lakes = []
for f in json.load(open(sys.argv[2]))["features"]:
    g = f["geometry"]
    for p in ([g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]):
        rings = [np.array(r)[:, :2] for r in p]
        if km2(rings[0]) > 15000: lakes.append(rings)
draw(im, lakes, 0)
print(len(lakes), "lakes over 15,000 km2")
m = np.array(im)
pad = 32 * K  # wrap in longitude so that the date line has no seam
w = np.pad(np.concatenate([m[:, -pad:], m, m[:, :pad]], axis=1), ((pad, pad), (0, 0)), mode="edge")
sd = distance_transform_edt(w) - distance_transform_edt(~w)
sd = (sd - 0.5 * np.sign(sd))[pad:-pad, pad:-pad].reshape(H, K, W, K).mean((1, 3)) / K
Image.fromarray(np.clip(np.round(128 + 5 * sd), 0, 255).astype(np.uint8)).save(sys.argv[3], optimize=True)
