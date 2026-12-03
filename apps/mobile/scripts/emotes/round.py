"""The emoji sets with round faces. Uses the drawing tools of draw.py."""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(HERE, 'draw.py'), encoding='utf8').read()
exec(src[:src.index('# ---------------------------------------------------------------- pieces')])

CX, CY, R = 48, 45, 37


def ball(fill, inner=None, inner_r=31):
    """A round face with a thick lower edge; `inner` is a second, smaller disc."""
    b = rect(CX - R, CY - R, 2 * R, 2 * R + 7, R, dark(inner or fill, .66), INK)
    b += dot(CX, CY, R, fill, INK)
    if inner:
        b += dot(CX, CY, inner_r, inner)
    return b


def shine(fill, r=30):
    from math import cos, radians, sin
    (x0, y0), (x1, y1) = [(CX + r * cos(radians(a)), CY + r * sin(radians(a))) for a in (214, 244)]
    return path(f'M{x0:.1f} {y0:.1f}A{r} {r} 0 0 1 {x1:.1f} {y1:.1f}', stroke=light(fill, .6), w=4.2)


def open_mouth(x0, x1, y, depth):
    m = (x0 + x1) / 2
    h = (x1 - x0) / 2
    b = path(f'M{x0} {y}H{x1}C{x1} {y + depth * .72:.1f} {m + h * .5:.1f} {y + depth} {m} {y + depth}C{m - h * .5:.1f} {y + depth} {x0} {y + depth * .72:.1f} {x0} {y}Z', INK, INK, 3)
    b += shape(f'M{x0 + 3} {y + 1.5}H{x1 - 3}V{y + 4}C{x1 - 3} {y + 6.5} {x1 - 5} {y + 7.5} {x1 - 7} {y + 7.5}H{x0 + 7}C{x0 + 5} {y + 7.5} {x0 + 3} {y + 6.5} {x0 + 3} {y + 4}Z', WHITE)
    b += shape(f'M{m - h * .55:.1f} {y + depth * .78:.1f}Q{m} {y + depth * .52:.1f} {m + h * .55:.1f} {y + depth * .78:.1f}Q{m} {y + depth * 1.1:.1f} {m - h * .55:.1f} {y + depth * .78:.1f}Z', TONGUE)
    return b


def joy_tears():
    return group(drop(11, 46, 8.5), 'rotate(38 11 46)') + group(drop(85, 46, 8.5), 'rotate(-38 85 46)')


def laughing(y=0):
    return (path(f'M27 {40 + y}L38 {34 + y}L27 {28 + y}', w=5) + path(f'M69 {40 + y}L58 {34 + y}L69 {28 + y}', w=5)
            + open_mouth(27, 69, 47 + y, 24))


def glove(fill, cuff):
    g = path('M20 78L38 88L44 76L26 66Z', cuff, INK, 4.4)
    g += path('M24 68C14 60 12 44 22 34C31 25 46 26 51 36C55 44 53 56 48 64C45 69 41 75 41 75Z', fill, INK, 5)
    g += path('M50 37C56 35 61 40 59 47C57 53 51 55 46 52', fill, INK, 5)
    g += path('M24 45Q26 37 33 34', stroke=light(fill, .6), w=5)
    return g


def gloves(left, right, cuff_l, cuff_r):
    a = group(glove(left, cuff_l), 'translate(-4 34) scale(.72) rotate(6 36 60)')
    b = group(glove(right, cuff_r), 'translate(100 34) scale(-.72 .72) rotate(6 36 60)')
    return b + a


def steam():
    puff = 'M14 30C8 30 5 26 6 21C7 16 13 15 15 17C17 11 26 12 26 19C31 20 31 28 25 30Z'
    return (path(puff, RIM, INK, 3.4, transform='translate(-4 -12)')
            + group(path(puff, RIM, INK, 3.4), 'translate(100 -12) scale(-1 1)'))


def furious():
    b = path('M25 31L42 39', w=6.5) + path('M71 31L54 39', w=6.5)
    b += dot(35, 43.5, 6, WHITE) + dot(61, 43.5, 6, WHITE) + dot(36.5, 44.5, 3.6, INK) + dot(59.5, 44.5, 3.6, INK)
    b += rect(31, 56, 34, 15, 7.5, WHITE, INK, 3.6)
    return b + path('M39.5 56.5V70.5M48 56.5V70.5M56.5 56.5V70.5M31.5 63.5H64.5', w=2.8)


def shades(lens=INK, line=WHITE, y=0):
    b = path(f'M9 {31 + y}H87', w=6)
    b += path(f'M15 {31 + y}H45V{40 + y}C45 {49 + y} 38 {54 + y} 30 {54 + y}C22 {54 + y} 15 {49 + y} 15 {40 + y}Z', lens, line, 3.4)
    b += path(f'M51 {31 + y}H81V{40 + y}C81 {49 + y} 74 {54 + y} 66 {54 + y}C58 {54 + y} 51 {49 + y} 51 {40 + y}Z', lens, line, 3.4)
    return b + path(f'M22 {47 + y}L34 {36 + y}', stroke=WHITE, w=3.8) + path(f'M58 {47 + y}L70 {36 + y}', stroke=WHITE, w=3.8)


def flame_hair():
    return (path('M22 34C14 22 22 12 25 4C33 8 35 14 34 20C39 14 42 8 41 1C53 5 58 14 55 23C60 20 63 14 63 8C74 15 79 24 74 36Z', '#FF5A1F', INK)
            + shape('M33 32C30 25 35 20 37 15C41 21 44 23 44 23C48 19 50 14 50 11C56 18 56 25 54 30Z', VOLT))


# ---------------------------------------------------------------- set A

def a_laugh():
    # An Ochno card gone round: white rim, yellow face, the suit's diamond behind it.
    b = ball(RIM, VOLT) + shape('M48 16L75 45L48 74L21 45Z', light(VOLT, .32))
    return svg(b + laughing(-1) + joy_tears())


def a_love():
    b = ball('#FFFDF7')
    b += heart(32, 35, 12.5, EMBER, INK, 3.2) + heart(64, 35, 12.5, EMBER, INK, 3.2)
    b += path('M31 56Q48 73 65 56', w=4.8) + oval(22, 55, 5, 3.5, '#FFB0A6') + oval(74, 55, 5, 3.5, '#FFB0A6')
    return svg(b + group(heart(81, 14, 10, '#FF6B8B', INK, 3.2), 'rotate(14 81 14)'))


def a_wow():
    # A domino's two halves: dots for eyes, one big dot for the mouth.
    b = ball(IVORY)
    b += path('M15 46H36M60 46H81', stroke='#B9AB86', w=3.2) + dot(48, 46, 4, '#C99A2E')
    b += eye(34, 31, 8) + eye(62, 31, 8)
    b += path('M26 16Q32 11 38 14', w=3.8) + path('M58 14Q64 11 70 16', w=3.8)
    b += oval(48, 64, 9.5, 11, INK) + oval(48, 69, 6, 5, TONGUE)
    return svg(b)


def a_cry():
    # A Ludo token seen from above.
    b = ball(TIDE) + dot(CX, CY, 29, 'none', dark(TIDE, .78), 4)
    b += path('M25 28Q31 22 38 24', w=4) + path('M71 28Q65 22 58 24', w=4)
    b += path('M25 37Q32 43 39 37', stroke=WHITE, w=4.8) + path('M57 37Q64 43 71 37', stroke=WHITE, w=4.8)
    b += path('M39 64Q48 54 57 64', stroke=WHITE, w=4.8)
    t = 'M28 43C23 52 13 58 11 69C9.5 77 14 84 20.500 84C27.500 84 31 78 31 72C31 62 33 53 36 46Z'
    b += path(t, TEAR, INK, 3.2) + group(path(t, TEAR, INK, 3.2), 'translate(96 0) scale(-1 1)')
    return svg(b + path('M18 69V75', stroke=WHITE, w=3.4) + path('M78 69V75', stroke=WHITE, w=3.4))


def a_angry():
    # A red dice on the boil.
    return svg(steam() + ball(EMBER) + furious())


def a_clap():
    b = ball(MOSS) + shine(MOSS)
    b += path('M23 31Q31 22 39 31', w=5) + path('M57 31Q65 22 73 31', w=5) + open_mouth(34, 62, 39, 15)
    return svg(b + gloves(EMBER, TIDE, RIM, '#FFE36B'))


def a_fire():
    b = flame_hair() + ball('#FF7A22', '#FF9A2E', 29)
    b = flame_hair() + group(ball('#FF8A2A'), 'translate(5 11) scale(.9)')
    b += path('M27 44L41 49', w=5) + path('M69 44L55 49', w=5) + eye(36, 54, 5.4) + eye(60, 54, 5.4)
    return svg(b + path('M34 67Q49 79 63 65', w=4.8))


def a_cool():
    # The Ochno wild: black, ringed in the four suits.
    b = ball(RIM, '#1C2026', 31)
    r = 33.5
    for d, c in ((f'M{CX} {CY - r}A{r} {r} 0 0 1 {CX + r} {CY}', TIDE), (f'M{CX + r} {CY}A{r} {r} 0 0 1 {CX} {CY + r}', VOLT), (f'M{CX} {CY + r}A{r} {r} 0 0 1 {CX - r} {CY}', MOSS), (f'M{CX - r} {CY}A{r} {r} 0 0 1 {CX} {CY - r}', EMBER)):
        b += el('path', d=d, fill='none', stroke=c, stroke_width=7)
    b += dot(CX, CY, 29, '#1C2026')
    return svg(b + shades() + path('M37 63Q50 71 61 60', stroke=WHITE, w=4.8))


# ---------------------------------------------------------------- set B: one round mascot

def b_laugh():
    return svg(ball(VOLT) + shine(VOLT) + laughing() + joy_tears())


def b_love():
    b = ball('#FF7C9C') + shine('#FF7C9C')
    return svg(b + heart(32, 34, 13, EMBER, INK, 3.2) + heart(64, 34, 13, EMBER, INK, 3.2) + open_mouth(30, 66, 53, 19))


def b_wow():
    c = '#3FC7D6'
    b = ball(c) + shine(c) + dot(32, 35, 11, WHITE, INK, 3.2) + dot(64, 35, 11, WHITE, INK, 3.2) + dot(32, 36, 5, INK) + dot(64, 36, 5, INK)
    return svg(b + oval(48, 63, 9, 11, INK) + oval(48, 68, 5.5, 4.5, TONGUE) + path('M27 18Q33 14 39 17', w=3.8) + path('M57 17Q63 14 69 18', w=3.8))


def b_cry():
    b = ball(TIDE) + shine(TIDE)
    b += path('M25 31L37 28', stroke=WHITE, w=4.2) + path('M71 31L59 28', stroke=WHITE, w=4.2)
    b += path('M24 40Q31 46 38 40', stroke=WHITE, w=5) + path('M58 40Q65 46 72 40', stroke=WHITE, w=5) + path('M38 68Q48 57 58 68', stroke=WHITE, w=5)
    s = 'M26 46H36V80C36 85 33 87 31 87C29 87 26 85 26 80Z'
    return svg(b + path(s, TEAR, INK, 3) + group(path(s, TEAR, INK, 3), 'translate(96 0) scale(-1 1)'))


def b_angry():
    return svg(steam() + ball(EMBER) + shine(EMBER) + furious())


def b_clap():
    b = ball(MOSS) + shine(MOSS)
    b += path('M23 31Q31 22 39 31', w=5) + path('M57 31Q65 22 73 31', w=5) + open_mouth(34, 62, 39, 15)
    return svg(b + gloves(VOLT, VOLT, RIM, RIM))


def b_fire():
    c = '#FF8A2A'
    b = flame_hair() + group(ball(c), 'translate(5 11) scale(.9)')
    b += path('M27 44L41 49', w=5) + path('M69 44L55 49', w=5) + eye(36, 54, 5.4) + eye(60, 54, 5.4)
    return svg(b + open_mouth(36, 60, 64, 11))


def b_cool():
    c = '#8A5AE8'
    return svg(ball(c) + shine(c) + shades(INK, INK) + path('M38 64Q52 70 62 60', w=4.8))


OUT = sys.argv[1]
NAMES = ['laugh', 'love', 'wow', 'cry', 'angry', 'clap', 'fire', 'cool']
os.makedirs(OUT, exist_ok=True)
html = ''
for s in 'ab':
    row = ''
    for n in NAMES:
        code = re.sub(r'(\d\.\d)00\b', r'\1', globals()[f'{s}_{n}']())
        open(os.path.join(OUT, f'r{s}-{n}.svg'), 'w', encoding='utf8').write(code)
        row += f'<img src="r{s}-{n}.svg" width="150">'
    small = ''.join(f'<img src="r{s}-{n}.svg" width="36" style="margin:8px">' for n in NAMES)
    html += f'<div style="background:{"#0F6A4E" if s == "a" else "#8C5430"};width:640px">{row}<br>{small}</div>'
open(os.path.join(OUT, 'sheet.html'), 'w').write(f'<body style="margin:0;background:#222">{html}')
