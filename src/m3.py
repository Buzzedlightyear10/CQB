# Hand-built 3D models (metres) for scenes that are side views in 2D.
# Path keyframes: [t, x, z, angle_deg, level]. Angle 0 faces +x (east), 90 faces +z (toward the viewer).
F = 3.2

def op(n, p, **kw):
    d = {"k": "o", "n": str(n), "p": p}; d.update(kw); return d

M3 = {}

# 3.3 scene 0: going up a straight stair, side view in 2D
M3[("3.3", 0)] = {
 "levels": 2, "w": 11, "d": 6, "open": "front", "loop": 7, "az": 0.35, "el": 0.38,
 "stairs": [[0, 0.2, 1.4, 1.3, 5.6, "x"]], "holes": [[1, 0.2, 1.4, 5.8, 1.5]],
 "walls": [[0, -5.5, 0.4, 3.2, 0.4]],
 "actors": [op(1, [[0, -4.4, 1.4, 0, 0], [0.6, -3.0, 1.4, 0, 0], [3.0, 3.0, 1.4, -20, 1], [4.5, 3.6, 0.6, -150, 1]], cone=4.5, spread=26),
            op(2, [[0, -5.0, 1.9, -20, 0], [1.0, -3.4, 1.6, -25, 0], [3.4, 2.4, 1.6, -60, 0.93], [4.5, 2.8, 1.8, -120, 1]], cone=4, spread=24),
            op(3, [[0, -4.8, 2.6, 180, 0], [4.5, -3.2, 2.4, 180, 0]], cone=3, spread=40),
            {"k": "h", "p": [[0, -3.6, -1.4, 20, 1]], "unseen": [[0, 4.4]], "seen": [[4.6, 99]]}],
 "shots": [[4.7, 3.6, 0.6, -3.6, -1.4, 1, 1]],
 "labels": [[5.8, 1.2, 2.6, "ground floor", "m"], [5.8, 4.4, 2.6, "first floor", "m"]],
 "caps": [[0, 9, "Muzzles up the stairwell, the last man covers below"]]}

# 3.4 scene 0: top-down clearance of a four-storey building
tower_stairs = [[lv, 4.0, -2.2, 1.3, 5.0, "x"] for lv in range(4)]
tower_holes = [[lv, 4.0, -2.2, 5.2, 1.5] for lv in range(1, 5)]
M3[("3.4", 0)] = {
 "levels": 4, "w": 13, "d": 8, "open": "front", "loop": 9, "az": 0.45, "el": 0.32,
 "stairs": tower_stairs, "holes": tower_holes,
 "extra": [{"box": [-3.5, 4 * F, -1.5, 3.2, 0.12, 3.2], "label": "roof landing"},
           {"box": [0, 0 * F + 0.02, 0, 12.8, 3.0, 7.8], "zone": "g", "op": 0.2, "t": [7.5, 99]},
           {"box": [0, 3 * F + 0.02, 0, 12.8, 3.0, 7.8], "zone": "g", "op": 0.22, "t": [2.2, 99]},
           {"box": [0, 2 * F + 0.02, 0, 12.8, 3.0, 7.8], "zone": "g", "op": 0.22, "t": [4.2, 99]},
           {"box": [0, 1 * F + 0.02, 0, 12.8, 3.0, 7.8], "zone": "g", "op": 0.22, "t": [6.2, 99]}],
 "actors": [op(1, [[0, -3.8, -1.4, 0, 4], [0.8, 6.2, -2.2, 180, 4], [2.0, 1.6, -2.2, 180, 3], [2.4, -2, 0.5, 160, 3], [3.0, 6.2, -2.2, 180, 3], [4.0, 1.6, -2.2, 180, 2], [4.4, -2, 0.5, 160, 2], [5.0, 6.2, -2.2, 180, 2], [6.0, 1.6, -2.2, 180, 1], [6.6, -2, 0.5, 160, 1]], cone=4.5, spread=30),
            op(2, [[0, -3.0, -1.0, 0, 4], [1.0, 6.4, -1.4, 180, 4], [2.2, 2.0, -1.6, 180, 3], [2.6, 1, 1.5, 120, 3], [3.2, 6.4, -1.4, 180, 3], [4.2, 2.0, -1.6, 180, 2], [4.6, 1, 1.5, 120, 2], [5.2, 6.4, -1.4, 180, 2], [6.2, 2.0, -1.6, 180, 1], [6.8, 1, 1.5, 120, 1]], cone=4, spread=30),
            {"k": "h", "p": [[0, -4.5, 1.2, 0, 1], [6.0, -4.5, 1.2, 0, 1], [6.6, -2.4, 3.6, 90, 1], [7.5, -3, 3.9, 90, 0.02], [8.5, -3, 8.5, 90, 0]], "seen": [[6.6, 99]]},
            op("C", [[0, -6.5, 10.5, -60, 0]], col="y", cone=4, spread=40), op("C", [[0, 2, 11, -110, 0]], col="y", cone=4, spread=40)],
 "labels": [[-8.2, 13.2, 0, "roof", "m"], [-7.8, 1.6, 4.4, "cordon below", "y"]],
 "caps": [[0, 9, "Floors turn green as they are cleared. The enemy is driven down into the cordon"]]}

# 3.5 scene 0: ladder to a first-floor window, cover man watching
M3[("3.5", 0)] = {
 "levels": 2, "w": 9, "d": 6, "noOuter": True, "loop": 8, "az": 0.55, "el": 0.28,
 "walls": [[lv, -4.5, -3, 4.5, -3, 3.0, 0, 0.24] for lv in (0, 1)] + [[lv, -4.5, -3, -4.5, 3, 3.0, 0, 0.24] for lv in (0, 1)] + [[lv, 4.5, -3, 4.5, 3, 3.0, 0, 0.24] for lv in (0, 1)] +
          [[0, -4.5, 3, 4.5, 3, 3.0, 0, 0.24],
           [1, -4.5, 3, -1.7, 3, 3.0, 0, 0.24], [1, -0.3, 3, 4.5, 3, 3.0, 0, 0.24], [1, -1.7, 3, -0.3, 3, 1.0, 0, 0.24], [1, -1.7, 3, -0.3, 3, 0.8, 2.2, 0.24]],
 "ladder": [-1.0, 4.7, 0.0, -1.0, 3.1, 4.2],
 "actors": [op(1, [[0, -1.0, 5.6, -90, 0], [1.0, -1.0, 5.2, -90, 0], [4.2, -1.0, 3.6, -90, 1.0], [5.6, -1.0, 2.0, -90, 1]], cone=3.5, spread=34, nocone=[[0, 4.6]]),
            op(2, [[0, -1.7, 5.7, -90, 0]], down=[[0, 99]]),
            op("C", [[0, 3.5, 10.5, -116, 0]], col="y", cone=9.5, spread=10)],
 "labels": [[5.6, 1.4, 3.3, "ground floor", "m"], [5.6, 4.6, 3.3, "first floor", "m"]],
 "caps": [[0, 9, "The cover man watches the window until number one is inside"]]}

# 3.6 scene 0: the basement, defender waiting in the dark
M3[("3.6", 0)] = {
 "levels": 1, "basement": True, "w": 11, "d": 7, "open": "front", "loop": 7, "az": 0.4, "el": 0.3, "night": True,
 "stairs": [[-1, 1.2, -1.5, 1.3, 4.6, "x"]], "holes": [[0, 1.2, -1.5, 4.8, 1.5]],
 "actors": [op(1, [[0, 5.0, -1.5, 180, 0], [3.0, 4.2, -1.5, 180, 0], [4.0, 3.6, -1.5, 180, 0]], cone=3.5, spread=30, nocone=[[0, 3.6]]),
            op(2, [[0, 5.0, -0.4, 180, 0]], down=[[0, 99]]),
            {"k": "h", "p": [[0, -3.8, 0.8, -20, -1]], "cone": 6.5, "spread": 14}],
 "labels": [[6.0, 1.6, 4.0, "ground floor", "m"], [6.0, -1.6, 4.0, "basement", "m"]],
 "caps": [[0, 9, "The defender waits in the dark, aimed at the bottom of the stairs"]]}

# 5.2 scene 0: two stairwells held in a tower
st52 = []
for lv in range(4):
    st52 += [[lv, -6.0, 0, 1.3, 5.0, "z"], [lv, 6.0, 0, 1.3, 5.0, "z"]]
holes52 = []
for lv in range(1, 5):
    holes52 += [[lv, -6.0, 0, 1.5, 5.2], [lv, 6.0, 0, 1.5, 5.2]]
M3[("5.2", 0)] = {
 "levels": 5, "w": 15, "d": 8, "open": "front", "loop": 8, "az": 0.35, "el": 0.3,
 "stairs": st52, "holes": holes52,
 "extra": [{"box": [0, 0, -3.1, 1.6, 5 * F - 0.3, 1.6], "dark": True, "label": "lift"},
           {"box": [-6.0, 2 * F + 0.05, 0, 1.6, 3.0, 5.4], "zone": "b", "op": 0.14}, {"box": [6.0, 2 * F + 0.05, 0, 1.6, 3.0, 5.4], "zone": "b", "op": 0.14}],
 "actors": [op("H", [[0, -4.6, 2.8, -90, 2]], cone=3, spread=50), op("H", [[0, 4.6, 2.8, -90, 2]], cone=3, spread=50),
            op(1, [[0, -3.2, 0.8, 0, 2], [6, 2.6, 0.8, 0, 2]], cone=4, spread=30), op(2, [[0, -3.8, 1.6, 0, 2], [6.3, 2.0, 1.6, 0, 2]])],
 "labels": [[-6, 5 * F + 0.8, 0, "stairs A", "b"], [6, 5 * F + 0.8, 0, "stairs B", "b"]],
 "caps": [[0, 9, "Both stairwells held before the floor is cleared. Never trust the lift"]]}

# 7.5 scene 1: hotel containment
st75 = []
for lv in range(5):
    st75 += [[lv, -7.0, 0, 1.3, 5.0, "z"], [lv, 7.0, 0, 1.3, 5.0, "z"]]
holes75 = []
for lv in range(1, 6):
    holes75 += [[lv, -7.0, 0, 1.5, 5.2], [lv, 7.0, 0, 1.5, 5.2]]
M3[("7.5", 1)] = {
 "levels": 6, "w": 17, "d": 8, "open": "front", "loop": 9, "az": 0.3, "el": 0.28,
 "stairs": st75, "holes": holes75,
 "extra": [{"box": [0, 2 * F + 0.05, 0, 16.8, 3.0, 7.8], "zone": "r", "op": 0.12}],
 "actors": [op("H", [[0, -5.6, 2.6, 0, 1]], cone=3, spread=50), op("H", [[0, 5.6, 2.6, 180, 1]], cone=3, spread=50),
            op("H", [[0, -5.6, 2.6, 0, 3]], cone=3, spread=50), op("H", [[0, 5.6, 2.6, 180, 3]], cone=3, spread=50),
            {"k": "h", "p": [[0, -1.5, 0.5, 0, 2], [4, 2.5, 0.3, 0, 2], [8, -1.5, 0.5, 180, 2]]}, {"k": "h", "p": [[0, 2, 2.2, 180, 2], [5, -2, 2.2, 180, 2], [9, 2, 2.2, 0, 2]]}],
 "labels": [[0, 2 * F + 3.4, 4.6, "attackers located on this floor", "r"]],
 "caps": [[0, 9, "Stairwells sealed above and below. The attackers' floor is isolated"]]}
