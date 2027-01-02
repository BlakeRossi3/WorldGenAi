"""Where the boughs and limbs of Poly Haven's scanned trees are (CC0), for trees.ts (D-123).
  python3 -I crowns.py CACHE_FOLDER OUT.json    the folder holds the models (boughs.cjs fetches them); needs numpy, scipy"""
import json, sys
import numpy as np
from scipy.cluster.vq import kmeans2

cache, out = sys.argv[1:3]
TREES = [('island_tree_01', 0), ('island_tree_02', 0), ('island_tree_03', 0), ('tree_small_02', 0), ('searsia_lucida', 0), ('searsia_lucida', 2)]
BOUGHS, LIMBS = (7, 14, 36), 14
TYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def read(name, node):
    """Points on its leaves and on its wood, each triangle's middle with its area: east, south, up."""
    d = json.load(open(f'{cache}/{name}/{name}.gltf'))
    raw = np.fromfile(f'{cache}/{name}/{name}.bin', np.uint8)

    def get(k, width):
        a = d['accessors'][k]; v = d['bufferViews'][a['bufferView']]; t = TYPES[a['componentType']]
        at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return raw[at:at + a['count'] * width * t().nbytes].view(t).reshape(-1, width)

    sets = {True: [], False: []}
    for part in d['meshes'][d['nodes'][node]['mesh']]['primitives']:
        p = get(part['attributes']['POSITION'], 3).astype(float)[get(part['indices'], 1)[:, 0].reshape(-1, 3)]
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
        leafy = 'leaves' in d['materials'][part['material']]['name'] or 'twig' in d['materials'][part['material']]['name']
        m = p.mean(1)
        sets[leafy].append(np.column_stack([m[:, 0], -m[:, 2], m[:, 1], area]))
    return np.vstack(sets[True]), np.vstack(sets[False])


rng = np.random.default_rng(1)
crowns = []
for name, node in TREES:
    leaves, wood = read(name, node)
    foot = wood[wood[:, 2] < np.quantile(wood[:, 2], 0.03)][:, :2].mean(0)
    pick = leaves[rng.choice(len(leaves), 30000, p=leaves[:, 3] / leaves[:, 3].sum())][:, :3]
    low, high = np.quantile(pick[:, 2], [0.01, 0.995])
    # It stands halfway between its foot and the middle of its crown; 1 is how far its boughs reach, and from its lowest to its top.
    middle = 0.5 * foot + 0.5 * pick[:, :2].mean(0)
    reach = np.quantile(np.linalg.norm(pick[:, :2] - middle, axis=1), 0.97)
    pick = np.column_stack([(pick[:, :2] - middle) / reach, (pick[:, 2] - low) / (high - low)])
    boughs = []
    for count in BOUGHS:
        c, label = kmeans2(pick, count, minit='++', seed=3, iter=40)
        far = [np.sqrt(((pick[label == k] - c[k])[:, :3] ** 2).sum(1).mean()) for k in range(count)]
        boughs += [[*c[k], 1.35 * far[k]] for k in range(count)]
    # Limbs: each of the middle set hangs on what is nearest to it that is nearer to the trunk, and carries all beyond it.
    tips = np.array(boughs[7:7 + LIMBS])[:, :3]
    nodes, parent = [np.array([0, 0, -0.15]), np.array([0, 0, 0.2])], [-1, 0]
    for k in np.argsort(np.linalg.norm(tips - nodes[1], axis=1)):
        way = [0]
        for n in range(1, len(nodes)): way.append(way[parent[n]] + np.linalg.norm(nodes[n] - nodes[parent[n]]))
        best = min(range(1, len(nodes)), key=lambda n: np.linalg.norm(tips[k] - nodes[n]) + 0.5 * way[n])
        nodes.append(tips[k]); parent.append(best)
    carries = np.ones(len(nodes))
    for n in range(len(nodes) - 1, 1, -1): carries[parent[n]] += carries[n]
    limbs = [[*(nodes[n]), np.sqrt(carries[n] / LIMBS), *nodes[parent[n]], np.sqrt(min(carries[parent[n]], LIMBS) / LIMBS)] for n in range(2, len(nodes))]
    crowns.append([[round(float(v), 2) for v in row] for row in boughs] + [[round(float(v), 2) for v in row[h:h + 4]] for row in limbs for h in (0, 4)])
    print(name, node, 'reach', round(reach, 2), 'crown', round(low, 2), round(high, 2), len(crowns[-1]))
json.dump([sum(c, []) for c in crowns], open(out, 'w'), separators=(',', ':'))
