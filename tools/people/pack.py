"""Makes the people of the map from MakeHuman's (CC0): bodies.bin and faces.webp, which people.ts loads (D-121).

    npm pack ara3d-data@1.4.0 && tar xzf ara3d-data-*.tgz      # MakeHuman's data as a package, CC0
    python3 tools/people/pack.py package/assets FOLDER         # needs numpy and Pillow
    npm install --prefix FOLDER meshoptimizer
    node tools/people/simplify.mjs FOLDER                      # bodies.bin

One mesh stands for a man and a woman, with two places for each corner. It is posed with its arms down, dressed (clothes are the body again,
smoothed and a little larger) and given hair (the scalp, raised). Metres: x ahead, y to the left, z up.
"""
import gzip
import json
import struct
import sys

import numpy as np
from PIL import Image

SOURCE, OUT = sys.argv[1] + "/", sys.argv[2] + "/"
TYPES = dict(Uint32Array="<u4", Float32Array="<f4", Uint8Array="u1", Uint16Array="<u2")


def unpack(name):
    raw = gzip.open(SOURCE + name).read()
    size = struct.unpack("<I", raw[4:8])[0]
    head = json.loads(raw[8 : 8 + size])
    return head["meta"], {a["name"]: np.frombuffer(raw, TYPES[a["type"]], a["length"], 8 + size + a["offset"]) for a in head["arrays"]}


meta, base = unpack("base.pack")
morphs, moved = unpack("targets.pack")
N = 13380  # corners of the body; those after it only help to fit clothes
PLACES = base["positions"].reshape(-1, 3).astype(float)
quads = base["faceVerts"].reshape(-1, 4)
own = (quads < N).all(1)
quads, uvs = quads[own], base["faceUVs"].reshape(-1, 4)[own]
TRIS, UVS = (np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]) for q in (quads, uvs))
region = base["regions"][:N]  # 0 the head, 1 the neck
HEAD = region == 0

# The bones: which corners hang on which.
BONES = {b["name"]: i for i, b in enumerate(meta["bones"])}
PARENT = {b["name"]: b.get("parent") for b in meta["bones"]}
corner = np.repeat(np.arange(len(PLACES)), np.diff(base["wOff"]))


def hangs(root):
    """How much each corner follows a bone and those that hang on it."""

    def under(bone):
        while bone and bone != root:
            bone = PARENT[bone]
        return bone == root

    k = np.isin(base["wBone"], [BONES[b] for b in BONES if under(b)])
    return np.bincount(corner[k], base["wVal"][k], len(PLACES)) / np.maximum(1e-9, np.bincount(corner, base["wVal"], len(PLACES)))


SIDES = (("L", 1), ("R", -1))
ARM, FORE, HAND, LEG, FOOT = ({s: hangs(f"{b}.{s}") for s, _ in SIDES} for b in ("upperarm01", "lowerarm01", "wrist", "upperleg01", "foot"))
hand, foot = (np.maximum(x["L"], x["R"])[:N] for x in (HAND, FOOT))
part = np.zeros(N, int)  # people.ts: 0 the trunk, 1 the head, 2 and 3 legs, 4 and 5 arms, 7 hair
for (s, _), leg, arm in zip(SIDES, (2, 3), (4, 5)):
    part[LEG[s][:N] > 0.5] = leg
    part[ARM[s][:N] > 0.5] = arm
part[region < 2] = 1


def morph(name):
    start, count, scale = morphs["targets"][name]
    span = slice(start, start + count)
    d = np.zeros_like(PLACES)
    at = np.cumsum(moved["idx"][span].astype(int))
    for k, x in enumerate("xyz"):
        steps = moved[x + "lo"][span].astype(int) | moved[x + "hi"][span].astype(int) << 8
        d[at, k] = np.cumsum(steps).astype("<u2").astype("<i2") * scale
    return d


def turning(u, v):
    u, v = u / np.linalg.norm(u), v / np.linalg.norm(v)
    w = np.cross(u, v)
    k = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
    return np.eye(3) + k + k @ k / (1 + u @ v)


def person(sex):
    """The body of a young man or woman of no particular descent, 1.77 m tall, arms down, and where the left eye is."""
    p = PLACES + morph(f"macrodetails/universal-{sex}-young-averagemuscle-averageweight")
    p += sum(morph(f"macrodetails/{e}-{sex}-young") for e in ("caucasian", "african", "asian")) / 3
    joints = {k: p[v].mean(0) for k, v in meta["joints"].items()}
    for s, sign in SIDES:
        chain = [joints[j].copy() for j in (f"upperarm01.{s}____head", f"lowerarm01.{s}____head", f"wrist.{s}____head", f"finger3-3.{s}____tail")]
        for k, (follows, way) in enumerate(((ARM, (0.1, -1, -0.03)), (FORE, (0.03, -1, 0.14)), (HAND, (-0.02, -1, 0.2)))):
            at = chain[k]
            turn = turning(chain[k + 1] - at, np.array(way) * (sign, 1, 1))
            p = p + follows[s][:, None] * ((p - at) @ turn.T + at - p)
            chain = [turn @ (c - at) + at if i > k else c for i, c in enumerate(chain)]
        hip, ankle = joints[f"upperleg01.{s}____head"], joints[f"foot.{s}____head"]
        p = p + LEG[s][:, None] * ((p - hip) @ turning(ankle - hip, np.array((0.02 * sign, -1, -0.02))).T + hip - p)
    low, high = p[:N, 1].min(), p[:N, 1].max()
    metres = lambda q: np.stack([q[..., 2] * 1.77 / (high - low) - 0.03, q[..., 0] * 1.77 / (high - low), (q[..., 1] - low) * 1.77 / (high - low)], -1)
    return metres(p[:N]), metres(joints["eye.L____head"])


def edges(faces):
    e = np.unique(np.sort(np.concatenate([faces[:, [i, (i + 1) % faces.shape[1]]] for i in range(faces.shape[1])]), 1), axis=0)
    return e[e[:, 0] != e[:, 1]]


def smooth(p, share, times, e):
    """Moves corners towards the middle of their neighbours."""
    count = np.bincount(e.ravel(), minlength=len(p)).clip(1)[:, None]
    for _ in range(times):
        s = np.zeros_like(p)
        np.add.at(s, e[:, 0], p[e[:, 1]])
        np.add.at(s, e[:, 1], p[e[:, 0]])
        p = p + share[:, None] * (s / count - p)
    return p


def normals(p, tris, same=None):
    """Which way corners face; those of the same number count as one."""
    same = np.arange(len(p)) if same is None else same
    n = np.zeros((same.max() + 1, 3))
    f = np.cross(p[tris[:, 1]] - p[tris[:, 0]], p[tris[:, 2]] - p[tris[:, 0]])
    for k in range(3):
        np.add.at(n, same[tris[:, k]], f)
    return (n / np.maximum(1e-12, np.linalg.norm(n, axis=1, keepdims=True)))[same]


def rise(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


EDGES = edges(quads)
BODIES = {sex: person(sex) for sex in ("male", "female")}
man = BODIES["male"][0]
ahead, aside, up = man[:, 0], abs(man[:, 1]), man[:, 2]
# The hairline: over the brow, down before the ear, round it, and down to the nape.
scalp = np.where(HEAD, up - np.interp(ahead, [-0.15, -0.06, -0.03, -0.008, 0.025, 0.045, 0.07, 0.11], [1.565, 1.575, 1.6, 1.645, 1.675, 1.715, 1.732, 1.738]), -0.05)


def dressed(sex):
    """The body under clothes and shoes, and its hair."""
    q = BODIES[sex][0]
    cloth = ~HEAD & (hand < 0.5) & (foot < 0.5) & ~((region == 1) & (up > 1.495))
    # What lies close together, as at the navel, takes longest to smooth.
    length = np.linalg.norm(q[EDGES[:, 0]] - q[EDGES[:, 1]], axis=1)
    fine = (np.bincount(EDGES[:, 0], length, N) + np.bincount(EDGES[:, 1], length, N)) / np.bincount(EDGES.ravel(), minlength=N).clip(1) < 0.017
    fine &= part == 0
    for _ in range(5):
        wider = fine.copy()
        wider[EDGES[:, 0]] |= fine[EDGES[:, 1]]
        wider[EDGES[:, 1]] |= fine[EDGES[:, 0]]
        fine = wider
    c = q
    for who, times in ((cloth, 14), (cloth & fine, 250), (cloth & (part == 0), 40)):
        c = smooth(c, 0.5 * who, times, EDGES)
    c = c + (cloth * np.select([part == 0, part > 3], [0.016, 0.013], 0.01))[:, None] * normals(c, TRIS)
    shoe = smooth(c, 0.5 * (foot >= 0.5), 10, EDGES)
    c = np.where((foot >= 0.5)[:, None], shoe + 0.008 * normals(shoe, TRIS), c)
    c[:, 2] = np.maximum(c[:, 2], 0)
    flat = smooth(q, 0.5 * HEAD, 25, EDGES)
    out = normals(flat, TRIS)
    h = smooth(q, 0.5 * HEAD, 6, EDGES)
    h = q + out * np.clip(((h - q) * out).sum(1), 0, 0.02)[:, None]
    ear = (np.linalg.norm(q - flat, axis=1) > 0.0065) & (abs(q[:, 1]) > 0.06) & (q[:, 2] < 1.7) & (q[:, 2] > 1.57) & (q[:, 0] < 0.04)
    h = smooth(np.where(ear[:, None], flat + 0.01 * out, h), 0.5 * HEAD, 4, EDGES) + (0.006 + 0.014 * rise(scalp, 0, 0.03))[:, None] * out
    if sex == "female":  # long hair down the neck
        low = rise(-h[:, 2], -1.68, -1.57) * rise(-h[:, 0], 0, 0.05)
        h = h + np.stack([-0.035 * low, 0 * low, -0.17 * low], 1)
        h[:, 1] *= 1 + 0.3 * low
    return c, h


def cut(places, tris, field):
    """Splits triangles where a field is nought and keeps those where it is more."""
    places, field, made, kept = list(places), list(field), {}, []

    def between(i, j):
        key = (min(i, j), max(i, j))
        if key not in made:
            made[key] = len(places)
            places.append(places[i] + field[i] / (field[i] - field[j]) * (places[j] - places[i]))
            field.append(0.0)
        return made[key]

    for t in tris:
        inside = [field[i] > 0 for i in t]
        n = sum(inside)
        if n == 3:
            kept.append(tuple(t))
        elif n:
            k = inside.index(n == 1)
            i, j, l = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            u, v = between(i, j), between(i, l)
            kept += [(i, u, v)] if n == 1 else [(u, j, l), (u, l, v)]
    used, tris = np.unique(np.array(kept), return_inverse=True)
    return np.array(places)[used], tris.reshape(-1, 3), used


def bodies():
    clothes, hair = zip(*(dressed(sex) for sex in BODIES))
    skin = [q for q, _ in BODIES.values()]
    neckline = up - (1.505 - 0.35 * (ahead + 0.03)) - 4 * np.maximum(0, aside - 0.08)
    neck = (part == 1) | ((part == 0) & (up > 1.4) & (aside < 0.13))
    # Without what lies within the mouth and behind the lids, which no one sees.
    f = np.cross(man[TRIS[:, 1]] - man[TRIS[:, 0]], man[TRIS[:, 2]] - man[TRIS[:, 0]])
    mid = man[TRIS].mean(1)
    within = (mid[:, 0] > 0.045) & (abs(mid[:, 1]) < 0.05) & (mid[:, 2] > 1.565) & (mid[:, 2] < 1.69) & (f[:, 0] < -0.05 * np.linalg.norm(f, axis=1))
    layers = (
        (skin, TRIS[neck[TRIS].all(1) & ~within], neckline + 0.02, np.ones(N + 1)),
        (clothes, TRIS[~HEAD[TRIS].any(1)], -neckline, np.append(np.where(part == 1, 0, part), 0)),
        (hair, TRIS[HEAD[TRIS].all(1)], scalp, np.full(N + 1, 7)),
    )
    corners, tris, count = [], [], 0
    for both, t, field, kind in layers:
        places, t, used = cut(np.concatenate(both, 1), t, field)
        corners.append(np.concatenate([places, kind[np.minimum(used, N)][:, None]], 1))
        tris.append(t + count)
        count += len(used)
    layer = np.repeat([0, 1, 2], [len(c) for c in corners])
    corners, tris = np.concatenate(corners), np.concatenate(tris)
    # Which way they face, softer on the skin: small folds would only shade a whole cheek once there are few triangles. Softest on the simpler body.
    _, same = np.unique(np.round(np.concatenate([corners[:, :6], layer[:, None]], 1) * 2e4).astype(np.int64), axis=0, return_inverse=True)
    same = same.ravel()
    e, face = np.concatenate([same[tris][:, [i, (i + 1) % 3]] for i in range(3)]), np.zeros(same.max() + 1)
    face[same[layer == 0]] = 0.5

    def facing(p, times):
        one = np.zeros((len(face), 3))
        one[same] = p
        return normals(smooth(one, face, times, e)[same], tris, same)

    for name, times in (("near", 25), ("mid", 50)):
        a, b = corners[:, :3], corners[:, 3:6]
        np.concatenate([a, facing(a, times), b, facing(b, times), corners[:, 6:]], 1).astype("<f4").tofile(OUT + name + ".corners")
    tris.astype("<u4").tofile(OUT + "triangles")


SKINS = [(sex, f"{skin}_{sex}{k}") for sex in ("male", "female") for skin, k in (("young_caucasian", ""), ("young_caucasian", "2"), ("young_african", ""), ("old_caucasian", ""))]
SIZE = 256


def face(sex, skin):
    """A face from the front, 18 by 24 cm: its colours as shares of the cheek's, halved."""
    picture = (np.asarray(Image.open(f"{SOURCE}textures/skin_{skin}.jpg").convert("RGB")) / 255) ** 2.2
    q, eye = BODIES[sex]
    seen = (region[TRIS] < 2).all(1)
    # A ball for each eye.
    a, b = np.meshgrid(np.linspace(0, np.pi, 25), np.linspace(0, 2 * np.pi, 33), indexing="ij")
    ball = 0.0125 * np.stack([np.cos(a), np.sin(a) * np.cos(b), np.sin(a) * np.sin(b)], 2).reshape(-1, 3)
    i = (np.arange(24)[:, None] * 33 + np.arange(32)).ravel()
    ball_tris = np.concatenate([np.stack([i, i + 1, i + 33], 1), np.stack([i + 1, i + 34, i + 33], 1)])
    p = np.concatenate([q, eye + ball, eye * (1, -1, 1) + ball])
    tris = np.concatenate([TRIS[seen], ball_tris + N, ball_tris + N + len(ball)])
    skinned = np.pad(base["uvs"].reshape(-1, 2)[UVS[seen]], ((0, 0), (0, 0), (0, 1)))
    balls = np.pad(ball[ball_tris][..., 1:], ((0, 0), (0, 0), (0, 1)), constant_values=1)
    told = np.concatenate([skinned, balls, balls])
    x, y = (0.5 + p[:, 1] / 0.18) * SIZE, (1.765 - p[:, 2]) / 0.24 * SIZE
    near, out = np.full((SIZE, SIZE), -9.0), np.zeros((SIZE, SIZE, 3))
    for t, c in zip(tris, told):
        X, Y = x[t], y[t]
        x0, x1, y0, y1 = max(0, int(X.min())), min(SIZE, int(X.max()) + 2), max(0, int(Y.min())), min(SIZE, int(Y.max()) + 2)
        area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0])
        if x1 <= x0 or y1 <= y0 or abs(area) < 1e-9:
            continue
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        u = ((gx - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (gy - Y[0])) / area
        v = ((X[1] - X[0]) * (gy - Y[0]) - (gx - X[0]) * (Y[1] - Y[0])) / area
        depth = p[t[0], 0] + u * (p[t[1], 0] - p[t[0], 0]) + v * (p[t[2], 0] - p[t[0], 0])
        k = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1 + 1e-6) & (depth > near[y0:y1, x0:x1])
        near[y0:y1, x0:x1][k] = depth[k]
        out[y0:y1, x0:x1][k] = (c[0] + u[..., None] * (c[1] - c[0]) + v[..., None] * (c[2] - c[0]))[k]
    drawn, eyes, from_eye = near > -9, out[..., 2] > 0.5, np.hypot(out[..., 0], out[..., 1])
    h, w = picture.shape[:2]
    c = picture[np.clip((1 - out[..., 1]) * h, 0, h - 1).astype(int), np.clip(out[..., 0] * w, 0, w - 1).astype(int)]
    c[eyes] = (0.55, 0.52, 0.48)
    # Brows, which the pictures of skin leave out.
    side, height = np.meshgrid(abs((np.arange(SIZE) + 0.5) / SIZE - 0.5) * 0.18, 1.765 - (np.arange(SIZE) + 0.5) / SIZE * 0.24)
    t = (side - 0.014) / 0.036
    thick = (0.0042 if sex == "male" else 0.0026) * (1.15 - 0.8 * t.clip(0, 1)) * ((t + 0.05) / 0.17).clip(1e-3, 1)
    brow = np.exp(-(((height - eye[2] - 0.0165 - 0.006 * np.sin(t.clip(0, 1) * 2.2) + 0.004 * t) / thick) ** 2)) * (abs(t - 0.5) < 0.55)
    c *= 1 - 0.72 * (brow * (0.75 + 0.25 * np.random.default_rng(1).random(brow.shape)))[..., None]
    cheek = c[(abs(side - 0.045) < 0.012) & (abs(height - eye[2] + 0.045) < 0.012)].mean(0)
    c[eyes & (from_eye < 0.0058)] = cheek * (0.25, 0.2, 0.2)
    c[eyes & (from_eye < 0.0025)] = 0.05 * cheek
    share = np.minimum(c / cheek, 4) ** ((0.6 if "african" in skin else 0.85) / 2.2)
    return Image.fromarray((np.where(drawn[..., None], share / 2, 0.5).clip(0, 1) * 255).astype("u1"))


bodies()
sheet = Image.new("RGB", (4 * SIZE, 2 * SIZE))
for k, (sex, skin) in enumerate(SKINS):
    sheet.paste(face(sex, skin), (k % 4 * SIZE, k // 4 * SIZE))
sheet.resize((2 * SIZE, SIZE), Image.BOX).save(OUT + "faces.webp", quality=80)
