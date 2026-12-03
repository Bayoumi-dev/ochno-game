"""Draws the emoji sets as plain SVG (no gradients, filters or styles, so the app can use them)."""
import os
import sys

OUT = sys.argv[1]
INK, WHITE, RIM = '#1B1C22', '#FFFFFF', '#F3F1EA'
EMBER, TIDE, MOSS, VOLT = '#E8452B', '#2A62E0', '#1E9A5F', '#F5B915'
IVORY, EDGE = '#FBF5E4', '#BFB08A'
TEAR, TONGUE = '#7CC4FF', '#FF7F8E'
W = 4  # outline


def dark(c, k=0.72):
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return '#%02X%02X%02X' % tuple(int(v * k) for v in (r, g, b))


def light(c, k=0.35):
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return '#%02X%02X%02X' % tuple(int(v + (255 - v) * k) for v in (r, g, b))


def el(tag, body='', **a):
    s = ' '.join(f'{k.replace("_", "-")}="{v}"' for k, v in a.items())
    return f'<{tag} {s}>{body}</{tag}>' if body else f'<{tag} {s}/>'


def path(d, fill='none', stroke=INK, w=W, **a):
    return el('path', d=d, fill=fill, stroke=stroke, stroke_width=w, stroke_linecap='round', stroke_linejoin='round', **a)


def shape(d, fill):
    return el('path', d=d, fill=fill)


def rect(x, y, w, h, r, fill, stroke=None, sw=W, **a):
    if stroke:
        a.update(stroke=stroke, stroke_width=sw)
    return el('rect', x=x, y=y, width=w, height=h, rx=r, fill=fill, **a)


def dot(x, y, r, fill, stroke=None, sw=W):
    a = dict(stroke=stroke, stroke_width=sw) if stroke else {}
    return el('circle', cx=x, cy=y, r=r, fill=fill, **a)


def oval(x, y, rx, ry, fill, stroke=None, sw=W, **a):
    if stroke:
        a.update(stroke=stroke, stroke_width=sw)
    return el('ellipse', cx=x, cy=y, rx=rx, ry=ry, fill=fill, **a)


def group(body, t):
    return el('g', body, transform=t)


def svg(body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">{body}</svg>'


def heart(cx, cy, s, fill, stroke=None, sw=3):
    d = f'M{cx} {cy + s * .9}C{cx - s * 1.5} {cy - s * .1} {cx - s * .85} {cy - s * 1.1} {cx} {cy - s * .35}C{cx + s * .85} {cy - s * 1.1} {cx + s * 1.5} {cy - s * .1} {cx} {cy + s * .9}Z'
    return path(d, fill, stroke or fill, sw if stroke else 0.5)


def eye(x, y, r=6.5):
    return dot(x, y, r, INK) + dot(x + r * .3, y - r * .35, r * .34, WHITE)


def drop(x, y, s):
    """A tear: point up."""
    return path(f'M{x} {y - s}C{x + s * .9} {y + s * .1} {x + s * .75} {y + s} {x} {y + s}C{x - s * .75} {y + s} {x - s * .9} {y + s * .1} {x} {y - s}Z', TEAR, INK, 2.6)


# ---------------------------------------------------------------- pieces

def card(fill, rot=-7):
    """An Ochno card, tilted."""
    b = rect(15, 12, 66, 80, 14, '#8E8B80', INK) + rect(15, 7, 66, 80, 14, RIM, INK)
    b += rect(21, 13, 54, 68, 9, fill)
    return b, rot


def die(fill, x=12, y=10, s=72, r=20):
    return (rect(x, y + 6, s, s, r, dark(fill, .66), INK) + rect(x, y, s, s, r, fill, INK)
            + path(f'M{x + 13} {y + 10}Q{x + 20} {y + 6.500} {x + 30} {y + 6.500}', stroke=light(fill, .6), w=4))


def domino():
    return (rect(25, 11, 46, 82, 11, EDGE, INK) + rect(25, 5, 46, 82, 11, IVORY, INK)
            + path('M33 46H63', stroke='#B9AB86', w=3) + dot(48, 46, 4, '#C99A2E'))


def pawn(fill):
    """A Ludo token."""
    d = 'M48 4C67 4 78 16 78 32C78 43 72 51 65 56C70 64 75 72 77 80C78 87 75 91 68 91H28C21 91 18 87 19 80C21 72 26 64 31 56C24 51 18 43 18 32C18 16 29 4 48 4Z'
    b = path(d, fill, INK)
    b += path('M24 81C39 86 57 86 72 81', stroke=dark(fill, .68), w=5)
    b += path('M28 17Q33 11 41 9.5', stroke=light(fill, .6), w=4)
    return b


# ---------------------------------------------------------------- set A: every reaction is a game piece

def a_laugh():
    b, rot = card(VOLT)
    f = shape('M48 15L74 47L48 79L22 47Z', light(VOLT, .3))
    f += path('M26 41L38 34.5L26 28', w=5) + path('M70 41L58 34.5L70 28', w=5)
    f += path('M27 48H69C69 64 60 73 48 73C36 73 27 64 27 48Z', INK, INK, 3)
    f += shape('M30 50H66V54C66 56 65 57 63 57H33C31 57 30 56 30 54Z', WHITE) + shape('M37 67C41 62.5 55 62.5 59 67C56 71 52 72.5 48 72.5C44 72.5 40 71 37 67Z', TONGUE)
    t = group(drop(12, 48, 8.5), 'rotate(38 12 48)') + group(drop(85, 44, 8.5), 'rotate(-38 85 44)')
    return svg(group(b + f, f'rotate({rot} 48 48)') + t)


def a_love():
    b = die('#FFFDF7')
    b += heart(33, 38, 12.500, EMBER, INK, 3.200) + heart(63, 38, 12.500, EMBER, INK, 3.200)
    b += path('M30 61Q48 78 66 61', w=4.800) + oval(22, 60, 5, 3.500, '#FFB0A6') + oval(74, 60, 5, 3.500, '#FFB0A6')
    b += group(heart(80, 15, 10, '#FF6B8B', INK, 3.200), 'rotate(14 80 15)')
    return svg(b)


def a_wow():
    b = domino()
    b += eye(38, 27, 7.500) + eye(58, 27, 7.500)
    b += path('M32 13Q37 9 42 12', w=3.800) + path('M54 12Q59 9 64 13', w=3.800)
    b += oval(48, 66, 9.500, 12, INK) + oval(48, 72, 6, 5, TONGUE)
    for d in ('M14 20L7 14', 'M14 34H5', 'M82 20L89 14', 'M82 34H91'):
        b += path(d, stroke=VOLT, w=5)
    return svg(b)


def a_cry():
    b = pawn(TIDE)
    b += path('M27 24Q33 18 39 20', w=4) + path('M69 24Q63 18 57 20', w=4)
    b += path('M27 32Q34 38 41 32', stroke=WHITE, w=4.8) + path('M55 32Q62 38 69 32', stroke=WHITE, w=4.8)
    b += path('M40 50Q48 41 56 50', stroke=WHITE, w=4.8)
    t = 'M30 38C24 48 13 55 11 66C9.5 74 14 80 20 80C27 80 30 74 30 68C30 58 33 48 37 40Z'
    b += path(t, TEAR, INK, 3.2) + group(path(t, TEAR, INK, 3.2), 'translate(96 0) scale(-1 1)')
    b += path('M18 65V71', stroke=WHITE, w=3.4) + path('M78 65V71', stroke=WHITE, w=3.4)
    return svg(b)


def a_angry():
    puff = 'M14 30C8 30 5 26 6 21C7 16 13 15 15 17C17 11 26 12 26 19C31 20 31 28 25 30Z'
    b = path(puff, RIM, INK, 3.200, transform='translate(-3 -11)') + group(path(puff, RIM, INK, 3.200), 'translate(99 -11) scale(-1 1)')
    b += die(EMBER, 12, 14, 72, 20)
    b += path('M25 37L42 45', w=6.500) + path('M71 37L54 45', w=6.500)
    b += dot(35, 49.500, 6, WHITE) + dot(61, 49.500, 6, WHITE) + dot(36.500, 50.500, 3.600, INK) + dot(59.500, 50.500, 3.600, INK)
    b += rect(30, 63, 36, 15, 7, WHITE, INK, 3.600) + path('M39 63.500V77.500M48 63.500V77.500M57 63.500V77.500M30.500 70.500H65.500', w=2.800)
    return svg(b)


def glove(fill, cuff):
    g = path('M20 78L38 88L44 76L26 66Z', cuff, INK, 3.600)
    g += path('M24 68C14 60 12 44 22 34C31 25 46 26 51 36C55 44 53 56 48 64C45 69 41 75 41 75Z', fill, INK)
    g += path('M50 37C56 35 61 40 59 47C57 53 51 55 46 52', fill, INK)
    g += path('M24 45Q26 37 33 34', stroke=light(fill, .6), w=4)
    return g


def a_clap():
    left = group(glove(EMBER, RIM), 'translate(-6 6) rotate(4 36 60)')
    right = group(glove(TIDE, '#FFE36B'), 'translate(102 6) scale(-1 1) rotate(4 36 60)')
    rays = ''.join(path(d, stroke=VOLT, w=5.500) for d in ('M48 20V7', 'M33 23L26 11', 'M63 23L70 11'))
    return svg(right + left + rays)


def a_fire():
    b = path('M50 4C54 18 66 24 73 37C82 54 79 78 62 87C54 92 40 92 32 87C15 78 13 57 22 42C24 47 27 50 31 51C29 34 38 16 50 4Z', '#FF5A1F', INK)
    b += shape('M50 34C53 44 62 48 66 58C71 70 65 82 55 85C51 86.500 45 86.500 41 85C30 81 27 69 32 59C34 63 37 65 40 65C39 53 43 42 50 34Z', VOLT)
    b += path('M34 55L45 59', w=4.500) + path('M64 55L53 59', w=4.500)
    b += eye(41, 63.500, 4.800) + eye(57, 63.500, 4.800)
    b += path('M39 73Q49 83 60 72', w=4.500)
    return svg(b)


def a_cool():
    b, rot = card('#1C2026', 6)
    f = ''
    for d, c in (('M21 22C21 17 25 13 30 13H48V47H21Z', EMBER), ('M48 13H66C71 13 75 17 75 22V47H48Z', TIDE), ('M21 47H48V81H30C25 81 21 77 21 72Z', MOSS), ('M48 47H75V72C75 77 71 81 66 81H48Z', VOLT)):
        f += shape(d, c)
    f += oval(48, 47, 23, 29, '#1C2026')
    # Sunglasses wider than the card.
    f += path('M10 34H86', w=6)
    f += path('M16 34H45V43C45 51 39 56 31 56C23 56 16 51 16 43Z', INK, WHITE, 3.200) + path('M51 34H80V43C80 51 73 56 65 56C57 56 51 51 51 43Z', INK, WHITE, 3.200)
    f += path('M22 50L34 38', stroke=WHITE, w=3.600) + path('M57 50L69 38', stroke=WHITE, w=3.600)
    f += path('M38 66Q50 72 59 63', stroke=WHITE, w=4.400)
    return svg(group(b + f, f'rotate({rot} 48 48)'))


# ---------------------------------------------------------------- set B: one mascot die, eight moods

def b_laugh():
    b = die(VOLT)
    b += path('M23 40L34 34L23 28', w=5) + path('M73 40L62 34L73 28', w=5)
    b += path('M26 48H70C70 64 60 73 48 73C36 73 26 64 26 48Z', INK, INK, 3)
    b += shape('M29 50H67V54C67 56 66 57 64 57H32C30 57 29 56 29 54Z', WHITE) + shape('M36 67C40 62 56 62 60 67C56 71.500 52 72.500 48 72.500C44 72.500 40 71.500 36 67Z', TONGUE)
    return svg(b + group(drop(13, 46, 8), 'rotate(38 13 46)') + group(drop(83, 46, 8), 'rotate(-38 83 46)'))


def b_love():
    b = die('#FF7C9C')
    b += heart(32, 36, 13, EMBER, INK, 3.200) + heart(64, 36, 13, EMBER, INK, 3.200)
    return svg(b + path('M28 57H68C68 69 59 75 48 75C37 75 28 69 28 57Z', INK, INK, 3) + shape('M36 70C40 65 56 65 60 70C56 74 52 74.500 48 74.500C44 74.500 40 74 36 70Z', TONGUE))


def b_wow():
    b = die('#3FC7D6')
    b += dot(32, 36, 11, WHITE, INK, 3.200) + dot(64, 36, 11, WHITE, INK, 3.200) + dot(32, 37, 5, INK) + dot(64, 37, 5, INK)
    return svg(b + oval(48, 64, 9, 11, INK) + oval(48, 69, 5.500, 4.500, TONGUE) + path('M24 20Q31 15 37 19', w=3.800) + path('M59 19Q65 15 72 20', w=3.800))


def b_cry():
    b = die(TIDE)
    b += path('M23 30L37 27', stroke=WHITE, w=4.200) + path('M73 30L59 27', stroke=WHITE, w=4.200)
    b += path('M24 41Q31 47 38 41', stroke=WHITE, w=5) + path('M58 41Q65 47 72 41', stroke=WHITE, w=5)
    b += path('M36 70Q48 58 60 70', stroke=WHITE, w=5)
    s = 'M26 47H36V80C36 85 33 87 31 87C29 87 26 85 26 80Z'
    return svg(b + path(s, TEAR, INK, 3) + group(path(s, TEAR, INK, 3), 'translate(96 0) scale(-1 1)'))


def b_angry():
    return a_angry()


def b_clap():
    b = die(MOSS)
    b += path('M23 33Q31 24 39 33', w=5) + path('M57 33Q65 24 73 33', w=5)
    b += path('M34 42H62C62 51 56 56 48 56C40 56 34 51 34 42Z', INK, INK, 3) + shape('M40 52C43 48.5 53 48.5 56 52C53 55 43 55 40 52Z', TONGUE)
    left = group(glove(VOLT, RIM), 'translate(-2 34) scale(.68) rotate(6 36 60)')
    right = group(glove(VOLT, RIM), 'translate(98 34) scale(-.68 .68) rotate(6 36 60)')
    return svg(b + right + left)


def b_fire():
    b = path('M30 24C24 14 32 8 33 2C40 6 42 12 41 17C45 12 46 6 45 1C56 6 58 14 55 20C60 18 62 13 62 9C70 15 70 24 64 30Z', '#FF5A1F', INK)
    b += die('#FF8A2A', 14, 22, 66, 19)
    b += path('M26 44L40 49', w=5) + path('M68 44L54 49', w=5) + eye(35, 54, 5.200) + eye(59, 54, 5.200)
    return svg(b + path('M33 69Q47 80 61 67', w=4.800))


def b_cool():
    b = die('#8A5AE8')
    b += path('M8 32H88', w=6) + path('M15 32H45V42C45 51 38 56 30 56C22 56 15 51 15 42Z', INK, INK, 3) + path('M51 32H81V42C81 51 74 56 66 56C58 56 51 51 51 42Z', INK, INK, 3)
    b += path('M22 49L34 37', stroke=WHITE, w=3.800) + path('M58 49L70 37', stroke=WHITE, w=3.800)
    return svg(b + path('M38 68Q52 73 62 63', w=4.800))


NAMES = ['laugh', 'love', 'wow', 'cry', 'angry', 'clap', 'fire', 'cool']
os.makedirs(OUT, exist_ok=True)
cells = {'a': '', 'b': ''}
for s in 'ab':
    for n in NAMES:
        code = globals()[f'{s}_{n}']().replace('.500', '.5').replace('.200', '.2').replace('.800', '.8')
        open(os.path.join(OUT, f'{s}-{n}.svg'), 'w', encoding='utf8').write(code)
        cells[s] += f'<img src="{s}-{n}.svg" width="150">'
    cells[s] += '<br>' + ''.join(f'<img src="{s}-{n}.svg" width="34" style="margin:8px">' for n in NAMES)
open(os.path.join(OUT, 'sheet.html'), 'w').write(f'<body style="margin:0;background:#0F6A4E;width:800px"><div style="display:block;width:640px">{cells["a"]}</div><div style="background:#8C5430;width:640px">{cells["b"]}</div>')
