"""The round emojis acting: every frame is drawn from the moment `t` (0..1) of a loop.
Only the face moves (eyes, brows, mouth, tears, steam, gloves, flames): the emoji stays put."""
import math
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'round.py'), encoding='utf8').read()
exec(src[:src.index('# ---------------------------------------------------------------- set A')])

FRAMES, MS, SIZE = 50, 44, 256
uid = 0


def keys(t, *ks):
    """Smoothly between (moment, value) pairs; values may be tuples or colours."""
    for (a, v), (b, w) in zip(ks, ks[1:]):
        if t <= b:
            k = 0 if b == a else max(0, min(1, (t - a) / (b - a)))
            k = k * k * (3 - 2 * k)
            return mix(v, w, k)
    return ks[-1][1]


def mix(v, w, k):
    if isinstance(v, str):
        p, q = ([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (v, w))
        return '#%02X%02X%02X' % tuple(round(x + (y - x) * k) for x, y in zip(p, q))
    if isinstance(v, tuple):
        return tuple(x + (y - x) * k for x, y in zip(v, w))
    return v + (w - v) * k


def wave(t, n, lo=0.0, hi=1.0):
    return lo + (hi - lo) * (0.5 - 0.5 * math.cos(2 * math.pi * n * t))


def n(v):
    return f'{v:.2f}'.rstrip('0').rstrip('.')


def line(x0, y0, x1, y1, w=5, stroke=INK):
    return path(f'M{n(x0)} {n(y0)}L{n(x1)} {n(y1)}', w=w, stroke=stroke)


def arc(x0, y0, cx, cy, x1, y1, w=5, stroke=INK):
    return path(f'M{n(x0)} {n(y0)}Q{n(cx)} {n(cy)} {n(x1)} {n(y1)}', w=w, stroke=stroke)


def mouth(cx, y, half, bend, open_=0, teeth=0.0, tongue=1.0, stroke=INK, w=4.8):
    """`bend` > 0 smiles, < 0 frowns. `open_` is how far the jaw drops."""
    global uid
    if open_ < 2:
        return arc(cx - half, y, cx, y + bend * 2, cx + half, y, w, stroke)
    top = y + bend * .35
    low = y + bend * 1.1 + open_ * 1.35
    d = (f'M{n(cx - half)} {n(y)}Q{n(cx)} {n(top)} {n(cx + half)} {n(y)}'
         f'C{n(cx + half)} {n(y + (low - y) * .75)} {n(cx + half * .55)} {n(low)} {n(cx)} {n(low)}'
         f'C{n(cx - half * .55)} {n(low)} {n(cx - half)} {n(y + (low - y) * .75)} {n(cx - half)} {n(y)}Z')
    uid += 1
    inside = ''
    if teeth > 0:
        inside += rect(n(cx - half), n(y - 6), n(half * 2), n(6 + teeth), 3, WHITE)
    if tongue > 0:
        inside += oval(n(cx), n(low + 2 - open_ * .12), n(half * .62), n(max(1, open_ * .55 * tongue)), TONGUE)
    return (f'<defs><clipPath id="m{uid}"><path d="{d}"/></clipPath></defs>' + path(d, INK, INK, 3)
            + f'<g clip-path="url(#m{uid})">{inside}</g>' + path(d, 'none', INK, 3))


def eye_at(x, y, r=6.5, shut=0.0, dx=0.0, dy=0.0, color=INK, glint=True):
    """A dot eye; `shut` 0..1 closes it."""
    if shut > .86:
        return arc(x - r, y, x, y + r * .55, x + r, y, 4.6, color)
    ry = r * (1 - shut)
    b = oval(n(x + dx), n(y + dy), n(r), n(max(1.4, ry)), color)
    if glint and shut < .45:
        b += dot(n(x + dx + r * .3), n(y + dy - ry * .35), n(r * .32), WHITE)
    return b


def ball_eye(x, y, r, pupil, dx=0.0, dy=0.0, shut=0.0):
    if shut > .86:
        return arc(x - 9, y, x, y + 6, x + 9, y, 4.8)
    return (oval(n(x), n(y), n(r), n(r * (1 - shut)), WHITE, INK, 3.2)
            + oval(n(x + dx), n(y + dy), n(pupil), n(pupil * (1 - shut * .8)), INK))


def happy(x, y, half=8, up=9):
    return arc(x - half, y, x, y - up, x + half, y, 5)


def squeeze(side, k):
    """> or <, opening to a happy arc as k goes 1 to 0."""
    s = 1 if side == 'L' else -1
    x0, x1 = (27, 38) if side == 'L' else (69, 58)
    y = 34
    return path(f'M{x0} {n(y + 1 + 5 * k)}L{n(x1 - s * 4 * (1 - k))} {n(y - 5 * (1 - k))}L{n(x0 + s * 11 * (1 - k))} {n(y + 1 - 7 * k)}' if k > .5
                else f'M{x0} {n(y + 3)}Q{n((x0 + x1) / 2)} {n(y - 9)} {x1} {n(y + 3)}', w=5)


def tear(x, y, s, rot=0):
    return group(drop(0, 0, n2(s)), f'translate({n(x)} {n(y)}) rotate({n(rot)})') if s > 1.2 else ''


def n2(v):
    return round(v, 2)


def heart_at(x, y, s):
    return heart(n2(x), n2(y), n2(s), EMBER, INK, 3.2) if s > 2 else ''


# ---------------------------------------------------------------- the performances

def laugh(t, base):
    """Holds it in, then cannot: the mouth bursts open, the eyes squeeze shut, tears fly."""
    b = base
    burst = keys(t, (0, 0), (.16, 0), (.26, 1), (.84, 1), (.96, 0), (1, 0))
    ha = wave((t - .26) / .58, 4) if .26 < t < .84 else 0
    if burst < .5:
        look = keys(t, (0, 0), (.08, 2), (.16, 0), (1, 0))
        b += eye_at(34, 35, 6.5, burst, look) + eye_at(62, 35, 6.5, burst, look)
        puff = keys(t, (0, 0), (.1, 1), (.18, 1), (.24, 0), (1, 0))
        b += oval(25, 52, 4 + 3 * puff, 3 + 2 * puff, '#F08A3C') + oval(71, 52, 4 + 3 * puff, 3 + 2 * puff, '#F08A3C')
    else:
        k = .62 + .38 * ha
        b += squeeze('L', k) + squeeze('R', k)
    b += mouth(48, 49 - burst * 1.5, 13 + 8 * burst, 6 - 2 * burst, burst * (9 + 8 * ha), 7 * burst, 1)
    if t > .3:
        for i in range(2):
            p = ((t - .3) / .6 + i * .5) % 1
            if t < .92 or p > .4:
                s = 8.5 * math.sin(math.pi * min(1, p * 1.15)) if p < .87 else 0
                d = 10 * p
                b += tear(13 - d * .5, 42 + d * 1.2, s, 38) + tear(83 + d * .5, 42 + d * 1.2, s, -38)
    return b


def love(t, base, big_mouth=False):
    """Looks, blinks, and opens two hearts."""
    fall = keys(t, (0, 0), (.22, 0), (.3, 1), (.86, 1), (.94, 0), (1, 0))
    blush = keys(t, (0, .25), (.25, .25), (.42, 1), (.84, 1), (1, .25))
    b = base
    b += f'<g opacity="{n(blush)}">' + oval(22, 55, 6, 4, '#FF9C92') + oval(74, 55, 6, 4, '#FF9C92') + '</g>'
    if fall < .5:
        shut = max(keys(t, (0, 0), (.19, 0), (.25, 1), (.3, 1), (1, 1)) if t < .5 else keys(t, (0, 1), (.88, 1), (.92, 1), (.97, 0), (1, 0)), 0)
        look = keys(t, (0, 0), (.08, -2.5), (.16, 2.5), (.22, 0), (1, 0))
        b += eye_at(32, 36, 7, shut, look) + eye_at(64, 36, 7, shut, look)
    else:
        beat = 11.5 + 2.4 * abs(math.sin(math.pi * 3 * (t - .3) / .56)) if .3 < t < .86 else 10
        s = beat * min(1, (fall - .5) * 2)
        b += heart_at(32, 35, s) + heart_at(64, 35, s)
    if big_mouth:
        b += mouth(48, 54, 14 + 4 * fall, 5, fall * (9 + 2.5 * wave(t, 3)), 6 * fall, 1)
    else:
        b += arc(37 - 6 * fall, 59 - 3 * fall, 48, 66 + 7 * fall, 59 + 6 * fall, 59 - 3 * fall, 4.8)
    for i in range(2):
        p = (t - .34 - i * .22) / .34
        if .1 < p < 1:
            x, side = (81, 14) if i == 0 else (16, -14)
            b += f'<g opacity="{n(min(1, 3 * (1 - p)))}">' + group(heart(0, 0, n2(9 * min(1, p * 3)), '#FF6B8B', INK, 3), f'translate({n(x + 2 * math.sin(p * 6))} {n(25 - 11 * p)}) rotate({side})') + '</g>'
    return b


def wow(t, base, ball=False):
    """Half asleep, a double take, then the jaw drops."""
    up = keys(t, (0, 0), (.3, 0), (.38, 1.12), (.44, 1), (.82, 1), (.93, 0), (1, 0))
    shut = keys(t, (0, .25), (.1, .25), (.15, 1), (.2, .25), (.25, 1), (.3, .1), (.36, 0), (.84, 0), (1, .25))
    q = wave(t, 11) * (1 if .48 < t < .82 else 0)
    look = keys(t, (0, 0), (.06, 2), (.28, 0), (1, 0))
    b = base
    if ball:
        r = 7.5 + 4.2 * up
        b += ball_eye(32, 35, r, 5.4 - 1.6 * up, look, 1 - up, shut) + ball_eye(64, 35, r, 5.4 - 1.6 * up, look, 1 - up, shut)
        ys, xs = 63, 18
    else:
        r = 6 + 2.6 * up
        b += eye_at(34, 31, r, shut, look) + eye_at(62, 31, r, shut, look)
        ys, xs = 64, 16
    y = xs + 5 - 7 * up
    b += arc(26, y + 2, 32, y - 3 - 3 * up, 38, y, 3.8) + arc(58, y, 64, y - 3 - 3 * up, 70, y + 2, 3.8)
    w, h = 5 + 4.5 * up, 1.6 + (9.6 + q) * up
    if up < .15:
        b += line(42, ys - 2, 54, ys - 2, 4.6)
    else:
        b += oval(48, n(ys - 2 + 1.5 * up), n(w), n(h), INK) + oval(48, n(ys - 2 + 1.5 * up + h * .45), n(w * .6), n(h * .42), TONGUE)
    return b


def cry(t, base, streams=False):
    """The lip trembles, the eyes well up, and it all runs down."""
    sob = keys(t, (0, 0), (.14, 0), (.28, 1), (.86, 1), (1, 0))
    shake = math.sin(t * 2 * math.pi * 9) * sob
    b = base
    b += line(24, 27 + 2 * sob, 38, 25 - 3 * sob, 4.2, WHITE if streams else INK) + line(72, 27 + 2 * sob, 58, 25 - 3 * sob, 4.2, WHITE if streams else INK)
    if sob < .5:
        wet = keys(t, (0, 0), (.06, 0), (.2, 1), (1, 1)) if t < .5 else 0
        for x in (32, 64):
            b += eye_at(x, 38, 6.5, sob * 1.4, 0, 0, WHITE, False) + dot(x, 38.5, 3.2 * (1 - sob), dark(TIDE, .45))
            if wet > .1:
                b += oval(x, n(43), n(6 * wet), n(2.6 * wet), TEAR, INK, 1.8)
    else:
        b += arc(25, 37, 32, 43 + shake, 39, 37, 5, WHITE) + arc(57, 37, 64, 43 + shake, 71, 37, 5, WHITE)
    b += mouth(48 + shake * .7, 63 + abs(shake), 9 + 1.5 * sob, -4 - 2.2 * sob, 0, stroke=WHITE)
    flow = keys(t, (0, 0), (.24, 0), (.46, 1), (.84, 1), (.97, 0), (1, 0))
    if flow > .04:
        if streams:
            y = 44 + 42 * flow
            s = f'M26 43H36V{n(y - 5)}C36 {n(y)} 33 {n(y + 1)} 31 {n(y + 1)}C29 {n(y + 1)} 26 {n(y)} 26 {n(y - 5)}Z'
            run = ''.join(line(31, 46 + ((t * 5 + i / 3) % 1) * (y - 54), 31, 50 + ((t * 5 + i / 3) % 1) * (y - 54), 3, WHITE) for i in range(3)) if flow > .5 else ''
            one = path(s, TEAR, INK, 3) + run
        else:
            def k(x0, y0, x, y_):
                return n(x0 + (x - x0) * flow), n(y0 + (y_ - y0) * flow)
            p = [k(31, 43, *q) for q in ((28, 43), (23, 52), (13, 58), (11, 69), (9.5, 77), (14, 84), (20.5, 84), (27.5, 84), (31, 78), (31, 72), (31, 62), (33, 53), (36, 46))]
            s = 'M%s %sC%s %s %s %s %s %sC%s %s %s %s %s %sC%s %s %s %s %s %sC%s %s %s %s %s %sZ' % sum(p, ())
            run = ''
            if flow > .7:
                f = (t * 4) % 1
                run = line(27 - 9 * f, 52 + 22 * f, 26 - 9 * f, 55 + 22 * f, 3.4, WHITE)
            one = path(s, TEAR, INK, 3.2) + run
        b += one + group(one, 'translate(96 0) scale(-1 1)')
    return b


def angry(t, make):
    """Simmers, narrows its eyes, grits its teeth, and blows steam."""
    mad = keys(t, (0, 0), (.12, 0), (.36, 1), (.84, 1), (1, 0))
    boil = math.sin(t * 2 * math.pi * 12) * max(0, mad - .55) * 2
    puffs = ''
    for i in range(2):
        p = (t - .42 - i * .2) / .34
        if 0 < p < 1:
            k = min(1, p * 3)
            puff = 'M14 30C8 30 5 26 6 21C7 16 13 15 15 17C17 11 26 12 26 19C31 20 31 28 25 30Z'
            one = group(path(puff, RIM, INK, 3.4 / max(.3, k)), f'translate({n(8 - 12 * k - 1.5 * p)} {n(10 - 14 * k - 4 * p)}) translate(17 22) scale({n(max(.2, k))}) translate(-17 -22)')
            puffs += f'<g opacity="{n(min(1, 3 * (1 - p)))}">' + one + group(one, 'translate(96 0) scale(-1 1)') + '</g>'
    b = puffs + make(mix('#F2765E', EMBER, mad))
    b += line(25, 27 + 4 * mad, 42, 29 + 10 * mad, 6.5) + line(71, 27 + 4 * mad, 54, 29 + 10 * mad, 6.5)
    lid = .55 * mad
    look = keys(t, (0, -2), (.1, -2), (.2, 2), (.34, 0), (1, 0)) if t < .95 else keys(t, (0, 0), (.95, 0), (1, -2))
    for x in (35, 61):
        b += oval(x, 43.5, 6.4, n(6.4 * (1 - lid * .45)), WHITE) + dot(n(x + look * .7), 44.2, 3.6, INK)
    h = 2 + 13 * keys(t, (0, 0), (.26, 0), (.42, 1), (.82, 1), (.94, 0), (1, 0))
    if h < 4:
        b += mouth(48, 64, 11, -4 - 2 * mad, 0)
    else:
        x0, w = 48 - 17 + boil, 34
        y0 = 63.5 - h / 2
        b += rect(n(x0), n(y0), w, n(h), n(h / 2), WHITE, INK, 3.6)
        grid = ''.join(f'M{n(x0 + i * 8.5)} {n(y0)}V{n(y0 + h)}' for i in (1, 2, 3)) + f'M{n(x0)} {n(y0 + h / 2 + boil * .5)}H{n(x0 + w)}'
        b += path(grid, w=2.8)
    return b


def clap(t, base, lg, rg, lc, rc):
    """Cheers with the gloves meeting on the beat."""
    beat = abs(math.sin(math.pi * 4 * t)) ** .7
    cheer = keys(t, (0, 0), (.12, 1), (.86, 1), (1, 0))
    b = base
    if cheer < .5:
        b += eye_at(31, 33, 6.2, 0) + eye_at(65, 33, 6.2, 0)
    else:
        lift = 2 * (1 - beat)
        b += happy(31, 34 - lift) + happy(65, 34 - lift)
    b += mouth(48, 42, 12 + 2.5 * cheer, 4, cheer * (6 + 4.5 * (1 - beat)), 4.5 * cheer, 1)
    dx = 13 * (1 - beat)
    a = group(glove(lg, lc), f'translate({n(-4 + dx)} 34) scale(.72) rotate(6 36 60)')
    c = group(glove(rg, rc), f'translate({n(100 - dx)} 34) scale(-.72 .72) rotate(6 36 60)')
    b += c + a
    if beat < .3 and .03 < t < .97:
        for d in ('M48 56V51', 'M40 58L37 54', 'M56 58L59 54'):
            b += path(d, stroke=VOLT, w=4)
    return b


def flames(t):
    """Flame hair, licking: the tips sway, each at its own pace."""
    a, c, d, e = (math.sin(2 * math.pi * (f * t + p)) for f, p in ((3, 0), (4, .3), (3, .55), (4, .8)))
    out = (f'M22 36C14 23 {n(21 + 2 * a)} 13 {n(24 + 4 * a)} {n(5 + 2.5 * c)}C32 9 35 15 34 21C39 15 {n(42 + 2 * c)} 9 {n(42 + 4 * c)} {n(2 + 2.5 * d)}'
           f'C53 6 58 15 55 24C60 21 63 15 {n(63 + 4 * d)} {n(9 + 3 * e)}C74 16 79 25 74 38Z')
    inner = (f'M33 34C30 26 35 21 {n(37 + 3 * a)} {n(16 + 2 * e)}C41 22 44 24 44 24C48 20 {n(50 + 2 * c)} 15 {n(50 + 3 * d)} {n(12 + 2 * a)}C56 19 56 26 54 32Z')
    return path(out, '#FF5A1F', INK) + shape(inner, VOLT)


def fire(t, body, grin=False):
    """A slow, wicked smile while the flames lick."""
    smirk = keys(t, (0, 0), (.18, 0), (.36, 1), (.8, 1), (.95, 0), (1, 0))
    wink = keys(t, (0, 0), (.5, 0), (.55, 1), (.62, 1), (.68, 0), (1, 0))
    b = flames(t) + body
    b += line(27, 43 + 2 * smirk, 41, 45 + 4.5 * smirk, 5) + line(69, 43 + 2 * smirk - 3 * smirk, 55, 45 + 4.5 * smirk, 5)
    look = keys(t, (0, -2), (.12, 2), (.24, 0), (.9, 0), (1, -2))
    b += eye_at(36, 55, 5.4, .3 * smirk, look) + eye_at(60, 55, 5.4, max(.3 * smirk, wink), look)
    if grin:
        b += mouth(48, 66, 10 + 4 * smirk, 4, smirk * 7, 5.5 * smirk, 0)
    else:
        b += arc(40 - 5 * smirk, 69, 49, 71 + 9 * smirk, 56 + 7 * smirk, 69 - 4.5 * smirk, 4.8)
    return b


def cool(t, base, lens, ring, stroke):
    """Sizes you up, drops the shades, and lets the smile come."""
    on = keys(t, (0, 0), (.24, 0), (.38, 1), (.84, 1), (.97, 0), (1, 0))
    smile = keys(t, (0, 0), (.36, 0), (.52, 1), (.82, 1), (.95, 0), (1, 0))
    b = base
    col = WHITE if stroke == WHITE else INK
    look = keys(t, (0, 0), (.07, -3), (.14, 3), (.22, 0), (1, 0))
    shut = keys(t, (0, 0), (.2, 0), (.25, .5), (.36, .5), (1, .2)) if t < .9 else 0
    if on < .9:
        if stroke == WHITE:
            for x in (32, 64):
                b += oval(x, 40, 7.5, n(7.5 * (1 - shut * .8)), WHITE) + dot(n(x + look * .9), 40, 3.6, INK)
        else:
            b += eye_at(32, 40, 6, shut, look) + eye_at(64, 40, 6, shut, look)
    dy = -22 + 22 * on
    b += shades(lens, ring, 0).replace('<path', '<path') if on > .995 else group(shades(lens, ring, 0), f'translate(0 {n(dy)})')
    g = (t - .52) / .22
    if 0 < g < 1:
        x = 12 + 76 * g
        b += f'<g opacity="{n(min(1, 4 * min(g, 1 - g)))}">' + line(x - 5, 50, x + 5, 34, 4, WHITE) + '</g>'
    b += arc(39 - 2 * smile, 64, 49, 65 + 7 * smile, 57 + 4 * smile, 64 - 4.5 * smile, 4.8, stroke)
    return b


def wild_ring():
    b = ball(RIM, '#1C2026', 31)
    r = 33.5
    for d, c in ((f'M{CX} {CY - r}A{r} {r} 0 0 1 {CX + r} {CY}', TIDE), (f'M{CX + r} {CY}A{r} {r} 0 0 1 {CX} {CY + r}', VOLT), (f'M{CX} {CY + r}A{r} {r} 0 0 1 {CX - r} {CY}', MOSS), (f'M{CX - r} {CY}A{r} {r} 0 0 1 {CX} {CY - r}', EMBER)):
        b += el('path', d=d, fill='none', stroke=c, stroke_width=7)
    return b + dot(CX, CY, 29, '#1C2026')


SMALL = lambda c: group(ball(c), 'translate(5 11) scale(.9)')
PINK, TEAL, ORANGE, VIOLET = '#FF7C9C', '#3FC7D6', '#FF8A2A', '#8A5AE8'
SETS = {
    'a': {
        'laugh': lambda t: laugh(t, ball(RIM, VOLT) + shape('M48 16L75 45L48 74L21 45Z', light(VOLT, .32))),
        'love': lambda t: love(t, ball('#FFFDF7')),
        'wow': lambda t: wow(t, ball(IVORY) + path('M15 46H36M60 46H81', stroke='#B9AB86', w=3.2) + dot(48, 46, 4, '#C99A2E')),
        'cry': lambda t: cry(t, ball(TIDE) + dot(CX, CY, 29, 'none', dark(TIDE, .78), 4)),
        'angry': lambda t: angry(t, lambda c: ball(c)),
        'clap': lambda t: clap(t, ball(MOSS) + shine(MOSS), EMBER, TIDE, RIM, '#FFE36B'),
        'fire': lambda t: fire(t, SMALL(ORANGE)),
        'cool': lambda t: cool(t, wild_ring(), INK, WHITE, WHITE),
    },
    'b': {
        'laugh': lambda t: laugh(t, ball(VOLT) + shine(VOLT)),
        'love': lambda t: love(t, ball(PINK) + shine(PINK), True),
        'wow': lambda t: wow(t, ball(TEAL) + shine(TEAL), True),
        'cry': lambda t: cry(t, ball(TIDE) + shine(TIDE), True),
        'angry': lambda t: angry(t, lambda c: ball(c) + shine(c)),
        'clap': lambda t: clap(t, ball(MOSS) + shine(MOSS), VOLT, VOLT, RIM, RIM),
        'fire': lambda t: fire(t, SMALL(ORANGE), True),
        'cool': lambda t: cool(t, ball(VIOLET) + shine(VIOLET), INK, INK, INK),
    },
}

if __name__ == '__main__':
    OUT = sys.argv[1]
    os.makedirs(OUT, exist_ok=True)
    for s, faces in SETS.items():
        for name, draw in faces.items():
            cells = ''.join(f'<div>{svg(draw(i / FRAMES))}</div>' for i in range(FRAMES))
            open(os.path.join(OUT, f'{s}-{name}.html'), 'w', encoding='utf8').write(
                '<!doctype html><style>html,body{margin:0;background:transparent}body{display:grid;grid-template-columns:repeat(10,%dpx)}div,svg{width:%dpx;height:%dpx;display:block}</style>%s' % (SIZE, SIZE, SIZE, cells))
