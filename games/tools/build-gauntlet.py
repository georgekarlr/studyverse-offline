"""Build the original Gauntlet characters, combat clips and arena offline."""
import json
import math as m
from pathlib import Path

import numpy as np
from breakwater_model import Model, running_clips

ROOT = Path(__file__).resolve().parents[1] / "study-session-games"
GAME = ROOT / 'breakwater-gauntlet-3d-playcanvas'
OUT = GAME / 'assets'
# armor, trim, energy, underlayer
colors = {
    'warrior': ('79ade7', 'ffcb65', '75ffff', '123254'),
    'iron': ('8595ae', 'ffc065', 'ff6836', '232f43'),
    'shadow': ('533782', 'ae82ec', 'fa7aff', '170e32'),
    'flame': ('66374a', 'ff6a21', 'fff150', '2e2333'),
    'frost': ('a4e6ff', 'f9ffff', '48ffff', '205296'),
    'thunder': ('4d60ac', 'ffd047', 'fffdb2', '14244a'),
    'venom': ('4a967a', 'b1e84a', 'edff57', '173943'),
    'cyber': ('354257', 'ed3761', '4dfffb', '10152d'),
    'abyss': ('315589', '27ded9', 'ffbe56', '142651'),
}
registry = {}
silver = 'e0f3ff'


def rotation(pitch, yaw=0, roll=0):
    x, y, z = (m.radians(v)/2 for v in (pitch, yaw, roll))
    a, b, c = map(m.cos, (x, y, z))
    i, j, k = map(m.sin, (x, y, z))
    return [i*b*c+a*j*k, a*j*c-i*b*k, a*b*k-i*j*c, a*b*c+i*j*k]


# Pose channels follow the runner rig, from pelvis through chest, helmet,
# left arm/leg and right arm/leg. Key all joints to allow short crossfades.
def combat_clips(a, kind):
    hero = kind == 'warrior'
    monster = kind in ('venom', 'abyss')
    if hero:
        running_clips(a)
    else:
        a.d['animations'] = []

    def clip(name, seconds, *poses):
        times = a.acc(np.linspace(0, seconds, len(poses)), 'SCALAR', bounds=True)
        samplers, channels = [], []
        for index, values in enumerate(zip(*poses)):
            path = 'rotation' if index else 'translation'
            data = [rotation(*v) if isinstance(v, tuple) else rotation(v) for v in values] if index else [
                [0, .92+v, 0] for v in values]
            output = a.acc(data, 'VEC4' if index else 'VEC3')
            samplers.append(dict(input=times, output=output))
            channels.append(dict(sampler=index, target=dict(node=index+1 if index else 1, path=path)))
        a.d['animations'].append(dict(name=name, channels=channels, samplers=samplers))

    rest = (-.03, (-6, -12), (7, 10), (12, 0, -15), 38, 16, -19, (-14, 0, 12), 39, -6, -12)
    breathe = (-.055, (-10, -8), (5, 8), (7, 0, -21), 44, 20, -22, (-9, 0, 17), 32, -4, -15)
    if monster:
        rest = (-.06, -4, 6, (-8, 0, -14), 8, 8, -12, (6, 0, 14), -10, -9, 12)
        breathe = (-.015, 3, -4, (6, 0, -5), -12, -7, 8, (-12, 0, 6), 12, 8, -12)
    clip('Guard', 1.65, rest, breathe, rest)
    if not hero:
        clip('Pursue', .85, rest,
             (-.06, (-9, 13), 7, -24, 12, 40, -32, 25, 14, -24, -24),
             breathe, (-.04, (-9, -13), 5, 25, 15, -24, -24, -24, 12, 40, -32), rest)
    wind = (-.12, (11, -52), (-9, 37), 2, 58, 19, -28, (43, -25, 58), 61, -19, -28)
    cut = (-.16, (-22, 44), (14, -32), (-38, -28, -24), 19, 51, -58, (70, 40, 9), 16, -21, -16)
    lift = (.06, (18, -17), -16, 75, 40, 21, -27, 107, 57, -10, -31)
    down = (-.28, (-42, 14), 12, 27, 26, 63, -75, 65, 12, -16, -43)
    if hero:
        clip('Slash', .46, rest, wind, cut, cut, rest)
        clip('Return', .46, rest, cut, wind, wind, rest)
        clip('Cleave', .46, rest, lift, down, down, rest)
        clip('Cast', .31, rest, (-.08, (-15, -23), 8, 97, 6, 43, -27, -51, 18, -17, -16), rest)
        clip('Evade', .35, rest, (-.39, (-46, 33, 18), 16, -39, 63, 63, -88, -42, 57, 58, -84), rest)
    else:
        high = kind in ('iron', 'flame', 'thunder', 'abyss')
        clip('Wind', .56, rest, lift if high else wind)
        clip('Strike', .31, lift if high else wind, down if high else cut, rest)
        clip('Weak', .85, (-.39, -36, -9, 20, 8, 80, -100, 16, 13, 10, -105),
             (-.42, -43, -16, 25, 10, 82, -103, 23, 13, 12, -101),
             (-.39, -36, -9, 20, 8, 80, -100, 16, 13, 10, -105))
    clip('Final', 1.02, rest, wind, lift, down, cut, rest)
    clip('Recoil', .23, rest, (-.1, (23, 16), -8, 23, 21, 38, -52, 23, 18, 6, -20), rest)
    clip('Defeat', .83, rest, (-.2, 22, 12, 45, 9, 52, -81, 76, 4, 25, -49),
         (-.66, 80, -8, 96, 12, -65, -10, 75, 11, -57, -33),
         (-.74, 88, 0, (85, 0, -33), 0, -80, -12, (86, 0, 32), 0, -77, -16))
    clip('Triumph', 1.1, rest, (0, (9, -15), -18, -25, 48, 5, -6, (83, -13, 23), 15, -5, -8),
         (0, (12, -12), -9, -23, 43, 6, -5, (90, -11, 28), 21, -4, -9))


def weapon(a, kind, x, gold, light):
    b = a.block
    b(x, .84, -.08, .052, .065, .52, '352034')
    b(x, .84, .19, .092, .09, .09, gold)
    if kind == 'iron':
        b(x, .84, -.72, .088, .09, 1.2, gold)
        b(x, .84, -1.1, .41, .8, .42, '384358')
        b(x, .84, -1.1, .43, .21, .44, light)
        for k in (-1, 1):
            b(x, .84+.35*k, -1.1, .48, .17, .5, gold)
    else:
        reach = {'shadow': .55, 'cyber': 1.36, 'frost': 1.2}.get(kind, 1.02)
        b(x, .84, -.25, .1, .4, .08, gold)
        b(x, .84, -.22, .12, .14, .11, light)
        b(x, .84, -.27-reach*.48, .05, .13, reach, silver)
        b(x, .84, -.27-reach*.45, .055, .052, reach*.93, light if kind != 'warrior' else '2e95ed')
        for side in (-1, 1):
            a.face(silver, (x+side*.025, .76, -.23-reach), (x, .84, -.49-reach),
                   (x+side*.025, .92, -.23-reach))
            b(x, .84+side*.17, -.29, .075, .068, .18, gold)


def armor(a, kind):
    steel, gold, light, dark = colors[kind]
    brute = kind in ('flame', 'thunder', 'iron')
    w = .32 if brute else (.20 if kind == 'shadow' else .24)
    b, c, l = a.block, a.drum, a.loft
    hip = a.bone('Pelvis', (0, .92, 0))
    l(0, 0, [(.76, .22, .15, 0), (.92, .18, .135, 0), (1, .15, .12, 0)], dark)
    c(0, .965, 0, .194, .063, gold)
    body = a.bone('Chest', (0, .99, 0), hip)
    l(0, 0, [(.98, .167, .126, 0), (1.27, w, .17, 0), (1.47, w*.87, .135, 0)], dark)
    for i in range(3):
        c(0, 1.033+.057*i, 0, .177+.012*i, .064, steel, 8, .161+.012*i)
    l(0, 0, [(1.16, .18, .16, 0), (1.32, w*1.06, .217, -.005),
             (1.46, w, .183, 0), (1.53, .12, .135, 0)], steel, 8)
    for z in (-.205, .186):
        b(0, 1.315, z, .11, .19, .04, gold)
        c(0, 1.34, z, .077, .071, light, 5, .038)
    if kind in ('warrior', 'frost', 'shadow'):
        cape = {'warrior':'d7334e', 'frost':'2263ad', 'shadow':'7828ae'}[kind]
        l(0, .2, [(.708, .233, .035, .105), (1.19, .18, .027, .048), (1.47, .204, .043, 0)], cape, 8)
        for y, z, width in [(.763, .332, .34), (1.15, .28, .065), (1.24, .269, .16)]:
            b(0, y, z, width, .048 if width != .065 else .24, .019, gold)
        c(0, 1.494, 0, .198, .083, cape)
    a.bone('Helm', (0, 1.53, 0), body)
    l(0, 0, [(1.515, .09, .123, -.015), (1.6, .145, .169, 0),
             (1.768, .146, .153, .01), (1.837, .081, .109, .015)], steel, 8)
    b(0, 1.669, -.143, .245, .094, .06, dark)
    b(0, 1.672, -.176, .211, .028, .01, light)
    b(0, 1.73, -.152, .28, .036, .04, gold)
    b(0, 1.606, -.158, .033, .117, .05, gold)
    if kind == 'warrior':
        l(0, .035, [(1.8, .035, .135, 0), (1.977, .054, .128, .014),
                     (1.941, .044, .055, .20), (1.788, .018, .023, .23)], 'ed4252', 8)
        b(0, 1.809, .047, .067, .065, .286, gold)
    elif kind == 'shadow':
        l(0, 0, [(1.724, .18, .2, 0), (1.83, .141, .16, .055), (1.91, .02, .028, .19)], dark)
    elif kind == 'cyber':
        c(0, 1.764, 0, .281, .12, dark, 12, .09)
        c(0, 1.71, 0, .287, .028, gold, 12)
    elif kind == 'iron':
        b(0, 1.845, 0, .32, .07, .293, steel)
        for i in range(-2, 3):
            b(.043*i, 1.599, -.164, .023, .052, .02, dark)
    else:
        for i in range(7):
            t = i*m.tau/7
            c(.14*m.sin(t), 1.848, .129*m.cos(t), .052, .31 if i%2 else .23, gold, 5, .003)
    for side in (-1, 1):
        x = side*(w+.046)
        arm = a.bone('Arm'+str(side), (x, 1.39, 0), body)
        c(x, 1.24, 0, .083, .33, dark, 8)
        r = .205 if brute else .144
        l(x, 0, [(1.293, r, r, 0), (1.438, r, r*.93, 0), (1.532, r*.59, r*.53, 0)], steel, 8)
        c(x, 1.31, 0, r*1.035, .046, gold, 8)
        if kind in ('thunder', 'flame', 'frost'):
            for i in range(2):
                c(x+i*.08*side, 1.55, 0, .068, .38-i*.15, light, 5, .006)
        a.bone('Gauntlet'+str(side), (x, 1.096, 0), arm)
        c(x, .965, 0, r*.6, .26, steel, 8, r*.79)
        c(x, 1.045, 0, r*.81, .047, gold, 8)
        c(x, .858, 0, r*.7, .091, gold, 8)
        b(x, .797, -.014, r*1.35, .142, r*1.32, dark)
        if kind in ('flame', 'thunder'):
            c(x, .797, -.046, .177, .21, steel, 7)
            c(x, .797, -.046, .184, .046, light, 7)
        elif side == 1 or kind in ('cyber', 'shadow'):
            weapon(a, kind, x, gold, light)
        else:
            for k, rad, col in ((.04, .299, gold), (.065, .26, steel), (.095, .116, light)):
                a.pad(x-k-.032, x-k, .94, -.043, rad, col)
        x = side*.108
        thigh = a.bone('Thigh'+str(side), (x, .91, 0), hip)
        c(x, .703, 0, .093, .42, dark, 8, .119)
        a.bone('Leg'+str(side), (x, .501, 0), thigh)
        c(x, .306, 0, .079, .441, steel, 8, .095)
        c(x, .465, 0, .109, .084, gold, 8)
        c(x, .169, 0, .085, .069, gold, 8)
        l(x, 0, [(.008, .099, .17, -.052), (.103, .1, .168, -.049), (.171, .08, .08, 0)], dark, 8)


def monster(a, kind):
    body, trim, eye, dark = colors[kind]
    b, c, l = a.block, a.drum, a.loft
    hips = a.bone('Core', (0, .92, 0))
    chest = a.bone('Shell', (0, .99, 0), hips)
    sea = kind == 'abyss'
    if sea:
        l(0, 0, [(.24, .26, .22, 0), (.64, .45, .43, .04),
                 (1.18, .48, .47, 0), (1.62, .3, .32, 0)], body)
    else:
        l(0, 0, [(.5, .28, .64, .06), (.88, .46, .77, 0), (1.18, .37, .72, -.08),
                 (1.33, .29, .36, -.19)], body)
        for i in range(7):
            c(0, 1.26-.055*i, -.39+i*.165, .132, .654-.045*i, trim, 6, .001)
        l(0, .55, [(.63, .13, .27, 0), (.89, .087, .31, .5), (1.26, .012, .012, .95)], trim)
    head_z = -.13 if sea else -.825
    a.bone('Head', (0, 1.19, head_z), chest)
    if sea:
        l(0, 0, [(1.09, .46, .45, 0), (1.62, .538, .52, .09),
                 (1.91, .29, .37, .28), (2.07, .065, .105, .42)], body)
        for i in range(7):
            c(.11*(i-3), 1.39, -.404, .072, .84-.07*abs(i-3), trim, 6, .005)
    else:
        l(0, head_z, [(.75, .31, .25, .04), (1.25, .397, .344, 0),
                      (1.53, .239, .23, .07)], body, 8)
        b(0, .889, head_z-.297, .48, .219, .35, dark)
        b(0, 1.06, head_z-.324, .495, .18, .375, body)
    for side in (-1, 1):
        x, z = .206*side, head_z-.328
        c(x, 1.238, z, .139, .127, dark, 7)
        b(x, 1.231, z-.12, .129, .075, .057, eye)
        c(x, .839, z-.15, .012, .342, silver, 5, .058)
        if not sea:
            c(x*1.37, 1.511, head_z, .114, .554, trim, 5, .014)
        for front in (True, False):
            z = -.43 if front else .417
            x = side*.35
            joint = a.bone(('Front' if front else 'Back')+str(side), (x, .91, z), chest if front else hips)
            if sea:
                l(x, z, [(.16, .18, .15, -.12), (.39, .196, .178, .026), (.96, .176, .136, .006)], body, 8)
                l(x*1.64, z, [(.16, .16, .19, .11), (.23, .17, .24, .31), (.54, .09, .087, .54),
                               (.72, .02, .02, .6)], trim, 7)
            else:
                c(x, .726, z, .169, .623, body, 7, .221)
                c(x, .583, z, .18, .077, dark, 7)
            a.bone(('Claw' if front else 'Heel')+str(side), (x, .443, z), joint)
            if sea:
                l(x*1.58, z, [(.05, .17, .33, 0), (.28, .22, .243, -.062),
                               (.61, .14, .163, -.36), (1.11, .1, .09, -.235),
                               (1.33, .021, .02, -.447)], body, 8)
                for j in range(5):
                    c(x*1.56, .41+j*.155, z-.433, .067, .039, trim, 6)
            else:
                c(x, .287, z, .119, .478, dark, 7, .152)
                b(x, .124, z-.047, .296, .215, .386, body)
                for i in (-1, 0, 1):
                    c(x+i*.095, .124, z-.259, .065, .23, eye, 5, .012)


def character(kind):
    a = Model()
    a.part('Warrior' if kind == 'warrior' else 'Champion')
    if kind in ('abyss', 'venom'):
        monster(a, kind)
    else:
        armor(a, kind)
    combat_clips(a, kind)
    a.save(kind, OUT, registry)


def polar(t, r, y):
    return (r*m.sin(t), y, r*m.cos(t))


def band(a, lo, hi, y, color, start=0, arc=m.tau, steps=64):
    for i in range(steps):
        t = start + arc*i/steps
        u = t + arc/steps
        a.face(color, polar(t, lo, y), polar(t, hi, y), polar(u, hi, y), polar(u, lo, y))


def arena():
    a = Model()
    b, c = a.block, a.drum
    stone, ink, rim = 'acb5c6', '1c2840', 'ffedb1'
    a.part('Bastion')
    # Low-contrast grout avoids subpixel black speckles in the distance.
    c(0, -1.24, 0, 15.64, 2.48, '909bb0', 64)
    for row in range(6):
        count = 12+row*8
        arc = m.tau/count
        for i in range(count):
            band(a, row*2.57+.028, (row+1)*2.57, .006, ['bccadf','b7bfd6','b4bed5'][(i+row)%3],
                 (i+(row%2)*.5)*arc, arc-.002, 4)
    for r, w in [(2, .32), (3.8, .1), (8, .04), (10.9, .45), (12, 1.1), (14, .46)]:
        band(a, r, r+w, .014, ink)
    for j in range(16):
        t = j*m.pi/8
        a.face(ink, polar(t, 2, .018), polar(t-.174, 3, .018),
               polar(t, 7.4 if j%2 == 0 else 4.9, .018), polar(t+.174, 3, .018))
        if j:
            x, _, z = polar(t, 15, 0)
            c(x, .46, z, .815, 1.02, ink, 8, .681)
            c(x, .991, z, .75, .105, stone, 8)
    a.part('Sigils')
    for r, w in [(1.47, .13), (2.086, .082), (10.99, .132), (12.95, .11), (14.1, .18)]:
        band(a, r, r+w, .025, 'ffffff')
    for j in range(32):
        t = j*m.pi/16
        band(a, 12.25, 12.75, .026, rim, t-.038, .076, 3)
        if j%2 == 0:
            a.face(rim, polar(t, 2.3, .026), polar(t-.065, 3, .026),
                   polar(t, 6.2 if j%4 == 0 else 4.4, .026), polar(t+.065, 3, .026))
    a.part('Portcullis')
    for i in range(-6, 7):
        b(i*.388, .91, 14.95, .112, 1.87, .17, ink)
        c(i*.388, 1.985, 14.95, .119, .36, rim, 5, .003)
    for y in (.23, 1.52):
        b(0, y, 14.95, 5.33, .186, .235, rim)
    for kind in list(colors)[1:]:
        _, trim, energy, dark = colors[kind]
        a.part(kind)
        # Place tall ornaments outside the chase camera's orbit.
        for j in range(1, 16):
            x, _, z = polar(j*m.pi/8, 19.4, 0)
            h = 4.6 if j%2 else 7
            if kind in ('iron', 'shadow'):
                c(x, h*.5-1, z, 1.28, h+2, dark, 8, 1.02)
                c(x, h, z, 1.24, .28, trim, 8)
                for k in range(5):
                    b(x+.9*m.sin(k*m.tau/5), h+.32, z+.9*m.cos(k*m.tau/5), .55, .68, .61, dark)
                if kind == 'shadow':
                    c(x, h+1, z, 1.03, 2.3, trim, 7, .005)
            elif kind in ('flame','frost','thunder'):
                for k in (-1, 0, 1):
                    size = h*(1-.36*abs(k))
                    c(x+k*1.22, size*.5-1, z, 1.21, size+2, dark if k else trim, 5, .033)
                c(x, h*.6, z, .978, .26, energy, 8)
            elif kind == 'venom':
                c(x, h*.5-1, z, .69, h+2, '4b3434', 6, .23)
                for i in range(3):
                    c(x, h-1+i, z, 2.75-i*.53, 2.8, ['185553','297863','62ae59'][i], 8, .76)
            elif kind == 'cyber':
                b(x, h*.5-1, z, 2.265, h+2, 2.265, dark)
                for i in range(4):
                    b(x, h-.46*i, z, 2.31, .135, 2.31, energy if j%2 else trim)
            else:
                c(x, h*.5-1, z, .487, h+2, '874439', 8, .29)
                b(x, h-.8, z, 3.58, .27, .31, rim)
                b(x, h-1.97, z, 2.98, 2.19, .083, trim if j%2 else dark)
    # All combat effects are local-space meshes. Only their transforms and
    # material tints change during play.
    a.part('Circle')
    band(a, .907, 1, 0, 'ffffff', steps=36)
    a.part('Line')
    b(0, 0, -.5, 1, .021, 1, 'ffffff')
    a.part('Arc')
    band(a, .796, 1, 0, 'ffffff', m.pi*.612, m.pi*.776, 22)
    a.part('Orb')
    a.loft(0, 0, [(-.98, .04, .04, 0),(-.55, .82, .82, 0),(0, 1, 1, 0),
                  (.55, .82, .82, 0),(.98, .04, .04, 0)], 'ffffff', 8)
    a.part('Burst')
    for i in range(9):
        x, _, z = polar(i*m.tau/9, .735, 0)
        c(x, .45, z, .131, 1.26 if i%2 == 0 else .83, 'ffffff', 4, .004)
    a.save('ring', OUT, registry)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    for name in colors:
        character(name)
    arena()
    # Keep the portable catalog small. Only copy the fields the runtime uses.
    rush = (ROOT/'breakwater-rush-3d-playcanvas/src/catalog.js').read_text()
    decks, geometry = rush.split('export const assets = ')[1].split(';\n', 1)
    source = json.loads(decks)
    del source['courier']
    fields = ('path', 'bytes', 'nodes', 'clips', 'section', 'timber', 'fallback')
    tables = {k: {p: v[p] for p in fields if v.get(p) or p == 'clips'}
              for k, v in {**source, **registry}.items()}
    for v in tables.values():
        assert (GAME/v['path']).stat().st_size == v['bytes']
    (GAME/'src/catalog.js').write_text('// Generated by the offline art build.\nexport const assets = '+
                                        json.dumps(tables, indent=2)+';\n'+geometry)
