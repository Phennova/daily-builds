"""Generate reference vectors for rng.test.js.

NumPy part needs numpy (run with a Python that has it, e.g. `py -3.12 tests/make_vectors.py`).
CPython `random` vectors come from the interpreter running this script.
"""
import json, os, random, sys

out = {"numpy": {}, "python": {}}
try:
    import numpy as np
    for s in [0, 1, 42, 123, 1234, 5489, 2024, 4294967295]:
        r = np.random.RandomState(s)
        u = r.rand(700).tolist()          # crosses a 624-word twist
        r = np.random.RandomState(s)
        n = r.randn(301).tolist()          # odd count: exercises the cached partner
        r = np.random.RandomState(s)
        ints = [int(r.randint(2008, 2025)) for _ in range(40)] + [int(r.randint(40, 400)) for _ in range(40)]
        r = np.random.RandomState(s)
        mixed = [r.rand(), r.randn(), r.rand(), r.randn(), r.randn(), r.rand()]
        out["numpy"][str(s)] = {"u": u, "n": n, "ints": ints, "mixed": mixed}
    out["numpy_version"] = np.__version__
except ImportError:
    print("numpy not available; numpy vectors skipped", file=sys.stderr)

for s in [0, 1, 42, 123, 2024, 4294967295, 4294967296, 123456789012]:
    r = random.Random(s)
    u = [r.random() for _ in range(700)]
    r = random.Random(s)
    g = [r.gauss(0, 1) for _ in range(301)]
    out["python"][str(s)] = {"u": u, "n": g}
out["python_version"] = sys.version.split()[0]

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vectors.json")
with open(path, "w") as f:
    json.dump(out, f)
print("wrote", path)
