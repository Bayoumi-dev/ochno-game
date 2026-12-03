"""Builds the Dudu Bubu fight sounds into assets/sounds/fight/.

The characters' own sounds (punch, kick, hit taken, guard, dodge, jump, win, lose) come from the
Panda Boxing pack as they are, only with each punch and kick cut in two where it lands: the
whoosh goes with the swing, the impact with the contact.

The rest (blasts, finishers, parries, falls) is layered from recordings.

Each sound layers recorded hits, voices and magic (apps/mobile/sound-sources, all CC0; see
CREDITS.md there), lined up so it starts exactly at the contact, then masters them alike:
rumble cut, presence for phone speakers, a small shared room, soft limiting and one loudness
per kind. Needs ffmpeg, numpy and scipy. Re-run after changing a recipe:

    python apps/mobile/scripts/make-fight-sounds.py [folder with the full sound packs]

With a folder, the recordings used are first copied from it into sound-sources.
"""

import pathlib
import shutil
import subprocess
import sys
import wave

import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 44100
HERE = pathlib.Path(__file__).resolve().parent.parent
SOURCES = HERE / "sound-sources"
OUT = HERE / "assets" / "sounds" / "fight"
PACKS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
rng = np.random.default_rng(11)

HITS = "hits37/hits/hit{:02d}.mp3.flac"
MEDIUM = [
    "combat150/01_combat_melee/impact_punch_medium_%s.wav" % n
    for n in (
        "000_48kHz_16bit_0.36s_bd322da3_s02",
        "001_48kHz_16bit_0.35s_bfeb7339_s02",
        "002_48kHz_16bit_0.42s_212c5895_s02",
        "003_48kHz_16bit_0.36s_a434f34d_s02",
        "004_48kHz_16bit_0.44s_0fa50bbe_s02",
    )
]
HEAVY = [
    "combat150/01_combat_melee/impact_punch_heavy_%s.wav" % n
    for n in (
        "000_48kHz_16bit_0.65s_8fb58ba7_s02",
        "001_48kHz_16bit_0.54s_fb104b0a_s02",
        "002_48kHz_16bit_0.46s_565485a1_s02",
        "003_48kHz_16bit_0.47s_2546df80_s02",
        "004_48kHz_16bit_0.54s_b437d453_s02",
    )
]
PUNCH = "punch/qubodupPunch/qubodupPunch{:02d}.flac"
BOOM = "combat150/03_explosions_destruction/"
SPELL = "combat150/04_magic_spells/"


# ---------------------------------------------------------------------------
# Tools
# ---------------------------------------------------------------------------

loaded: dict[str, np.ndarray] = {}


def load(path: str) -> np.ndarray:
    if path not in loaded:
        flat = SOURCES / path.replace("/", "__").replace(" ", "_")
        if PACKS is not None:
            SOURCES.mkdir(exist_ok=True)
            shutil.copyfile(PACKS / path, flat)
        raw = subprocess.run(
            ["ffmpeg", "-v", "error", "-i", str(flat), "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"],
            capture_output=True,
            check=True,
        ).stdout
        loaded[path] = np.frombuffer(raw, np.float32).astype(float)
    return loaded[path].copy()


def level(x: np.ndarray, ms: float = 4) -> np.ndarray:
    n = max(1, int(RATE * ms / 1000))
    return np.sqrt(np.convolve(x**2, np.ones(n) / n, mode="same") + 1e-12)


def fade(x: np.ndarray, start: float = 0.0005, end: float = 0.03) -> np.ndarray:
    a, b = int(start * RATE), min(len(x), int(end * RATE))
    x[:a] *= np.linspace(0, 1, a)
    x[-b:] *= np.linspace(1, 0, b) ** 1.5
    return x


def hit(path: str, seconds: float = 0.32, rate: float = 1.0) -> np.ndarray:
    """The loudest blow of a recording, cut to start the instant it lands."""
    x = load(path)
    e = level(x, 3)
    peak = int(e.argmax())
    # Back from the peak to where it rises out of what came before.
    i = peak
    while i > 0 and e[i] > 0.16 * e[peak] and peak - i < 0.05 * RATE:
        i -= 1
    return norm(fade(pitch(x[i : i + int(seconds * rate * RATE)], rate), end=seconds * 0.4))


def part(path: str, start: float, seconds: float, rate: float = 1.0, end: float = 0.2) -> np.ndarray:
    x = load(path)[int(start * RATE) : int((start + seconds * rate) * RATE)]
    x = pitch(x, rate)
    n = int(seconds * RATE)
    x = np.concatenate([x, np.zeros(max(0, n - len(x)))])[:n]
    return norm(fade(x, end=end))


def pitch(x: np.ndarray, rate: float) -> np.ndarray:
    if rate == 1:
        return x
    at = np.arange(0, len(x) - 1, rate)
    return np.interp(at, np.arange(len(x)), x)


def norm(x: np.ndarray) -> np.ndarray:
    return x / (np.abs(x).max() + 1e-9)


def mix(*parts) -> np.ndarray:
    """(gain, samples) or (gain, samples, seconds late)."""
    parts = [(p[0], p[1], p[2] if len(p) > 2 else 0.0) for p in parts]
    out = np.zeros(max(int(at * RATE) + len(x) for _, x, at in parts))
    for g, x, at in parts:
        i = int(at * RATE)
        out[i : i + len(x)] += g * x
    return out


def high(x, f):
    return sosfilt(butter(2, f, "high", fs=RATE, output="sos"), x)


def low(x, f):
    return sosfilt(butter(2, f, "low", fs=RATE, output="sos"), x)


def band(x, a, b):
    return sosfilt(butter(2, [a, b], "band", fs=RATE, output="sos"), x)


def t(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def drop(f0: float, f1: float, seconds: float, decay: float) -> np.ndarray:
    x = t(seconds)
    f = f1 + (f0 - f1) * np.exp(-x / (seconds * 0.2))
    return np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-x / decay)


def air(seconds: float) -> np.ndarray:
    return rng.standard_normal(int(seconds * RATE)) / 3


def chime(freqs, gap: float, decay: float) -> np.ndarray:
    parts = []
    for i, f in enumerate(freqs):
        x = t(decay * 4)
        s = sum(a * np.sin(2 * np.pi * f * k * x) * np.exp(-x * k**0.6 / decay) for k, a in ((1, 1), (2.01, 0.4), (3.98, 0.16), (6.7, 0.05)))
        parts.append((0.5, s * np.clip(x / 0.002, 0, 1), i * gap))
    return norm(mix(*parts))


def swoosh(seconds: float, peak: float, f_low: float, f_high: float, sharp: float = 2.4) -> np.ndarray:
    """Air pushed aside: noise whose pitch and level rise to `peak` (seconds) and fall."""
    x = t(seconds)
    shape = np.where(x < peak, (x / peak) ** sharp, np.exp(-(x - peak) / (seconds * 0.16)))
    n = air(seconds)
    out = np.zeros_like(n)
    size = 512
    for i in range(0, len(n), size):
        k = shape[min(i + size // 2, len(shape) - 1)]
        c = f_low + (f_high - f_low) * k
        a, b = max(0, i - 1024), i + size
        seg = band(n[a:b], max(60, c * 0.62), min(20000, c * 1.5))
        out[i:b] += seg[i - a :][: len(out[i:b])]
    return norm(fade(out * shape, 0.004, 0.03))


# A short room, shared by everything, so layers from different places sit together.
_x = t(0.26)
ROOM = rng.standard_normal(len(_x)) * np.exp(-_x / 0.055) * np.clip((_x - 0.006) / 0.01, 0, 1)
ROOM = band(ROOM, 250, 6500)
ROOM /= np.sqrt((ROOM**2).sum())


def master(x: np.ndarray, loud: float, room: float, drive: float, tail: float) -> np.ndarray:
    x = np.concatenate([x, np.zeros(int(tail * RATE))])
    x = high(x, 48)
    # Phones hardly play lows: bring out the crack, and hint at the bass with its overtones.
    bass = low(x, 150)
    x = x + 0.5 * band(np.tanh(bass * 4), 150, 700) * np.abs(bass).max()
    x = x + 0.35 * band(x, 1800, 4500)
    x = x + room * fftconvolve(x, ROOM)[: len(x)]
    x = norm(x)
    x = np.tanh(x * drive) / np.tanh(drive)
    e = level(x, 30).max()
    x = x * (loud / e)
    peak = np.abs(x).max()
    if peak > 0.97:
        x = np.tanh(x / peak * 1.3) / np.tanh(1.3) * 0.97
    return fade(x, 0.0003, 0.04)


def save(name: str, x: np.ndarray, loud=0.4, room=0.14, drive=1.6, tail=0.1) -> None:
    x = master(norm(x), loud, room, drive, tail)
    # No dead tail: cut where it can't be heard any more.
    e = level(x, 10)
    end = np.where(e > 0.004)[0][-1] + int(0.02 * RATE)
    x = fade(x[:end], 0.0003, 0.03)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def several(name: str, sounds, **how) -> None:
    for i, x in enumerate(sounds):
        save(f"{name}{i + 1}", x, **how)


# ---------------------------------------------------------------------------
# The set
# ---------------------------------------------------------------------------


def read_pack(name: str) -> np.ndarray:
    with wave.open(str(SOURCES / "panda-boxing" / f"{name}.wav"), "rb") as w:
        assert (w.getnchannels(), w.getsampwidth(), w.getframerate()) == (1, 2, RATE)
        return np.frombuffer(w.readframes(w.getnframes()), "<i2") / 32768


def write(name: str, x: np.ndarray) -> None:
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def landing(x: np.ndarray) -> int:
    """Where the impact starts after the whoosh."""
    e = level(x, 2)
    peak = int(e[: int(0.16 * RATE)].argmax())
    before = e[: int(0.05 * RATE)].max()
    i = peak
    while i > 0 and e[i] > before * 1.5:
        i -= 1
    return i


def characters() -> None:
    for pack, name in (("bear", "dudu"), ("panda", "bubu")):
        for strike, title in (("punch", "Punch"), ("kick", "Kick")):
            x = read_pack(f"{pack}_{strike}")
            at = landing(x)
            # The whoosh, faded out just past the landing in case it misses.
            swing = x[:at].copy()
            write(f"{name}{title}Swing", fade(swing, 0.002, 0.02))
            write(f"{name}{title}", fade(x[at:].copy(), 0.0005, 0.01))
            print(f"{name}{title}: whoosh {at / RATE * 1000:.0f} ms, impact {(len(x) - at) / RATE * 1000:.0f} ms")
        for sound, title in (("hit-taken", "Hurt"), ("guard", "Guard"), ("dodge", "Dodge"), ("jump", "Jump"), ("win", "Win"), ("lose", "Lose")):
            write(f"{name}{title}", read_pack(f"{pack}_{sound}"))


def strikes() -> None:
    # The finisher's swing peaks 70 ms in: the game starts it that long before it can land.
    several("swingBig", [mix((1, swoosh(0.42, 0.07, 180, 1000 + i * 180, 1.3)), (0.5, swoosh(0.32, 0.07, 600, 2600, 2))) for i in range(2)], loud=0.26, room=0.1, drive=1)
    several("parry", [mix((0.9, hit(HITS.format(n), 0.16)), (0.55, high(hit("sfx100b/sfx100v2_metal_hit_01.ogg", 0.5, r), 900)), (0.4, chime([1568 * r, 2093 * r], 0.02, 0.14))) for n, r in ((12, 1.25), (18, 1.4))], loud=0.33, room=0.22)
    save("guardBreak", mix((1, hit(HITS.format(19), 0.4)), (0.8, hit("sfx100/slam_01.ogg", 0.3)), (0.7, hit(HEAVY[0], 0.4, 0.8)), (0.35, high(hit(BOOM + "BreakGlass_03_s01.wav", 0.3, 0.8), 900), 0.01), (0.5, drop(140, 40, 0.4, 0.14))), loud=0.46, room=0.2, drive=2.2)
    several(
        "ko",
        [
            mix(
                (1, hit(HITS.format(n), 0.45)),
                (0.9, hit(HEAVY[2 + i], 0.45, 0.72)),
                (0.7, hit(HITS.format(12 + i), 0.2)),
                (0.8, drop(160, 34, 0.9, 0.28)),
                (0.45, low(hit(BOOM + "explosion_crunch_000_48kHz_16bit_0.78s_e875be4e_s04.wav", 0.75, 0.8), 900), 0.01),
            )
            for i, n in enumerate((36, 20))
        ],
        loud=0.5,
        room=0.3,
        drive=2.3,
        tail=0.25,
    )


def body() -> None:
    several("thud", [mix((1, hit("creature2/stomp_01.ogg", 0.32, 0.9 + i * 0.1)), (0.6, hit(HEAVY[i], 0.3, 0.8)), (0.3, low(hit("sfx100/slam_02.ogg", 0.25, 1 + i * 0.1), 2500))) for i in range(3)], loud=0.34, room=0.12)
    several("step", [mix((1, high(hit("sfx100b/sfx100v2_footstep_%02d.ogg" % (1 + i % 2), 0.14, 0.75 + i * 0.08), 180)), (0.5, hit("combat150/01_combat_melee/SmallImpact_%02d_s01.wav" % (1 + i % 3), 0.08, 0.8))) for i in range(4)], loud=0.1, room=0.04, drive=1)
    several("land", [mix((1, hit("combat150/01_combat_melee/SmallImpact_%02d_s01.wav" % (2 + i), 0.16, 0.6)), (0.5, low(hit("sfx100b/sfx100v2_footstep_01.ogg", 0.14, 0.7), 3000))) for i in range(2)], loud=0.16, room=0.05, drive=1.2)


def riser(seconds: float, f0: float, f1: float) -> np.ndarray:
    x = t(seconds)
    k = x / seconds
    f = f0 * (f1 / f0) ** k
    phase = 2 * np.pi * np.cumsum(f) / RATE
    wobble = 1 + 0.35 * np.sin(2 * np.pi * (9 + 20 * k) * x)
    return norm((np.sin(phase) + 0.4 * np.sin(2.01 * phase) + 0.2 * np.sin(3 * phase)) * wobble * k**1.6)


def power() -> None:
    fire_roar = lambda s: norm(low(high(air(s), 90), 1400) * (0.6 + 0.4 * low(air(s), 18) * 12))
    # Unlocked.
    save("ready", mix((1, chime([1046.5, 1318.5, 1568, 2093], 0.055, 0.22)), (0.5, part("magic/magical_1_0.ogg", 0.3, 0.8, 1.2)), (0.25, swoosh(0.4, 0.2, 800, 5200, 1.5))), loud=0.24, room=0.3, drive=1.1, tail=0.2)

    # Gathering: rises for 480 ms and stops as the blast leaves.
    s = 0.48
    ramp = (t(s) / s) ** 1.4
    save("chargeDudu", fade(mix((1, fire_roar(s) * ramp), (0.6, riser(s, 70, 260)), (0.5, part("magic/magical_4.ogg", 0.05, s, 0.8, 0.02) * ramp)), 0.01, 0.015), loud=0.28, room=0.1, drive=1.5, tail=0.02)
    s = 0.42
    ramp = (t(s) / s) ** 1.4
    save("chargeBubu", fade(mix((0.7, riser(s, 420, 1700)), (0.8, part("magic/magical_3.ogg", 0.05, s, 1.1, 0.02) * ramp), (0.5, high(air(s), 3500) * ramp), (0.4, chime([1568, 1760, 2093, 2349, 2637, 3136], 0.06, 0.1)[: int(s * RATE)])), 0.01, 0.015), loud=0.24, room=0.16, drive=1.2, tail=0.02)

    # Let go: a blow, then it roars away.
    s = 0.95
    away = np.exp(-t(s) / 0.3) * np.clip(t(s) / 0.01, 0, 1)
    save(
        "blastDudu",
        mix(
            (1, hit("combat150/02_combat_ranged/HeavyShot_01_s01.wav", 0.5, 0.8)),
            (0.8, fire_roar(s) * away),
            (0.7, hit(SPELL + "Fire Spell Impact 4_s06.wav", 0.8)),
            (0.6, hit(HITS.format(20), 0.35, 0.8)),
            (0.6, drop(220, 45, 0.6, 0.2)),
            (0.35, swoosh(0.7, 0.06, 200, 1500, 1)),
        ),
        loud=0.42,
        room=0.25,
        drive=2,
        tail=0.2,
    )
    s = 0.8
    away = np.exp(-t(s) / 0.22) * np.clip(t(s) / 0.008, 0, 1)
    zip_ = norm(drop(2400, 500, s, 0.22) + 0.5 * drop(3600, 760, s, 0.16))
    save(
        "blastBubu",
        mix(
            (0.8, hit("combat150/02_combat_ranged/HeavyShot_03_s01.wav", 0.4, 1.35)),
            (0.55, zip_),
            (0.5, high(air(s), 2500) * away),
            (0.6, part("magic/magical_3.ogg", 0.25, 0.9, 1.4, 0.5)),
            (0.5, hit(SPELL + "Ice Spell Impact 5_s06.wav", 0.6, 1.15)),
            (0.4, swoosh(0.5, 0.05, 700, 4200, 1)),
        ),
        loud=0.38,
        room=0.25,
        drive=1.7,
        tail=0.2,
    )

    # It lands.
    several(
        "burstDudu",
        [
            mix(
                (1, hit(BOOM + n, 1.1, r)),
                (0.8, hit(HITS.format(h), 0.4, 0.85)),
                (0.7, hit(HEAVY[i], 0.45, 0.7)),
                (0.6, hit(BOOM + "BlastImpact_0%d_s01.wav" % (1 + i), 0.55)),
                (0.6, drop(150, 32, 0.9, 0.3)),
                (0.4, fire_roar(0.9) * np.exp(-t(0.9) / 0.25)),
            )
            for i, (n, r, h) in enumerate((("explosion_crunch_001_48kHz_16bit_1.36s_5803a7f0_s04.wav", 1, 21), ("explosion_crunch_003_48kHz_16bit_1.55s_4b973e9c_s04.wav", 1.05, 34)))
        ],
        loud=0.5,
        room=0.3,
        drive=2.3,
        tail=0.2,
    )
    several(
        "burstBubu",
        [
            mix(
                (1, hit(SPELL + "Ice Spell Impact %d_s06.wav" % n, 0.8)),
                (0.8, hit(BOOM + "BlastImpact_0%d_s01.wav" % (2 + i), 0.5, 1.2)),
                (0.8, hit(HITS.format(h), 0.35)),
                (0.6, hit(HEAVY[3 + i], 0.4, 0.85)),
                (0.45, chime([2093, 2637, 3136, 2349, 1760], 0.045, 0.2)),
                (0.5, drop(260, 60, 0.5, 0.16)),
            )
            for i, (n, h) in enumerate(((4, 13), (1, 31)))
        ],
        loud=0.46,
        room=0.32,
        drive=2,
        tail=0.2,
    )
    # On a guard, or knocked back.
    save("blastBlock", mix((1, low(hit(BOOM + "BlastImpact_03_s01.wav", 0.5, 0.85), 2200)), (0.8, low(hit(HEAVY[1], 0.35, 0.75), 1500)), (0.4, band(air(0.5) * np.exp(-t(0.5) / 0.1), 300, 2000))), loud=0.38, room=0.2)
    save("reflect", mix((1, hit(HITS.format(12), 0.2)), (0.7, high(hit("sfx100b/sfx100v2_metal_hit_01.ogg", 0.6, 1.1), 700)), (0.6, chime([1046.5, 1568, 2093, 3136], 0.018, 0.22)), (0.6, swoosh(0.5, 0.06, 500, 3800, 1), 0.02), (0.5, drop(1800, 300, 0.4, 0.14), 0.02)), loud=0.4, room=0.28, drive=1.8, tail=0.2)
    save("clash", mix((1, hit(BOOM + "ElectricExplosion_s01.wav", 1.0, 1.1)), (0.8, hit(BOOM + "BlastImpact_01_s01.wav", 0.5)), (0.6, hit(HITS.format(36), 0.4, 0.8)), (0.5, chime([1568, 2637], 0.03, 0.25))), loud=0.48, room=0.32, drive=2.1, tail=0.25)
    save("fizzle", mix((1, hit(BOOM + "BlastImpact_02_s01.wav", 0.4, 0.8)), (0.6, band(air(0.5) * np.exp(-t(0.5) / 0.13), 500, 5000))), loud=0.2, room=0.2)

    # Boost and finisher.
    save("boost", mix((1, swoosh(0.55, 0.16, 300, 4200, 1.3)), (0.6, riser(0.4, 220, 1300)), (0.5, hit("combat150/02_combat_ranged/HeavyShot_02_s01.wav", 0.4, 1.1), 0.15), (0.4, chime([784, 1174.7, 1568], 0.05, 0.16), 0.1)), loud=0.3, room=0.22, tail=0.15)
    s = 0.85
    ramp = (t(s) / s) ** 1.3
    save("finisher", mix((1, riser(s, 55, 420)), (0.7, fire_roar(s) * ramp), (0.6, part("magic/magical_4.ogg", 0.0, s, 0.7, 0.05) * ramp), (0.8, hit(HEAVY[0], 0.4, 0.6))), loud=0.3, room=0.16, drive=1.6, tail=0.05)
    # The finisher's own impact, under the punch or kick.
    save("finisherHit", mix((1, hit(BOOM + "explosion_crunch_000_48kHz_16bit_0.78s_e875be4e_s04.wav", 0.75, 0.9)), (1, hit(HITS.format(19), 0.45)), (0.8, hit(HEAVY[4], 0.5, 0.66)), (0.7, hit(HITS.format(11), 0.2)), (0.7, drop(140, 32, 0.8, 0.26))), loud=0.5, room=0.3, drive=2.3, tail=0.2)

    # The ring: a real bell, struck twice.
    ding = norm(part("sfx100/gong_01.ogg", 0.012, 0.9, 1.9, 0.5) + 0.35 * chime([1174.7], 0, 0.35)[: int(0.9 * RATE)])
    save("bell", mix((1, ding), (1, ding, 0.2)), loud=0.3, room=0.2, drive=1.2, tail=0.2)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.wav"):
        old.unlink()
    characters()
    strikes()
    body()
    power()
    files = list(OUT.glob("*.wav"))
    print(len(files), "sounds,", sum(f.stat().st_size for f in files) // 1024, "KB")
