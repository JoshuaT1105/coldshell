"""Shared helpers for the independent checks. Everything here talks to the Rust core through its `probe` example only."""
import json, math, os, subprocess, sys
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
OUT = os.path.join(ROOT, "data/validation"); os.makedirs(OUT, exist_ok=True)
TARGET = os.environ.get("CARGO_TARGET_DIR", os.path.join(ROOT, "core/target"))
PROBE = os.path.join(TARGET, "release/examples/probe")
FILLER = dict(calcite=0, barite=1, rutile=2, glass=3, iron=4)
VOIDS = dict(blend=0, ignore=1, pores=2)


def build():
    subprocess.run(["cargo", "build", "--release", "--example", "probe"], cwd=os.path.join(ROOT, "core"), check=True,
                   env={**os.environ, "CARGO_TARGET_DIR": TARGET}, stderr=subprocess.DEVNULL)


def probe(lines):
    """Runs a list of commands, returns one parsed JSON value per command."""
    if not os.path.exists(PROBE): build()
    p = subprocess.run([PROBE], input="\n".join(lines) + "\n", capture_output=True, text=True)
    if p.returncode: raise RuntimeError(p.stderr[-2000:])
    return [json.loads(l) for l in p.stdout.splitlines()]


def recipe(fillers, thickness, air, substrate=0.0, impurity=0.0, order=0.5, voids="blend"):
    """fillers = [(name, share of solids, d50 um, geometric std)]"""
    q = [thickness, air, substrate, impurity, order, VOIDS[voids]]
    for n, s, d, g in fillers: q += [FILLER[n], s, d, g]
    return " ".join(repr(float(x)) for x in q)


def model():
    """model.bin as named arrays."""
    d = os.path.join(ROOT, "app/public/data")
    meta = json.load(open(os.path.join(d, "model.json"))); a = np.fromfile(os.path.join(d, "model.bin"), "<f8")
    return {k: a[p:p + n] for k, (p, n) in meta["layout"].items()}


def save(name, obj):
    def clean(o):
        if isinstance(o, dict): return {k: clean(v) for k, v in o.items()}
        if isinstance(o, (list, tuple, np.ndarray)): return [clean(v) for v in o]
        if isinstance(o, (np.floating, float)): return float(f"{o:.6g}") if math.isfinite(o) else None
        if isinstance(o, np.integer): return int(o)
        if isinstance(o, np.bool_): return bool(o)
        return o
    with open(os.path.join(OUT, name + ".json"), "w") as f: json.dump(clean(obj), f, indent=1)
    print("wrote", name + ".json")


def rms(x): return float(np.sqrt(np.mean(np.square(x))))
