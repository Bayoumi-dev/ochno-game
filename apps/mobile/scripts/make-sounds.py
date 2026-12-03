"""Synthesizes Ochno's placeholder sound effects into assets/sounds/.

Short, quiet, original sounds made from sine waves and filtered noise, so the app has
game feel before a sound designer delivers the real set. Re-run after changing a recipe:

    python apps/mobile/scripts/make-sounds.py
"""

import pathlib
import wave

import numpy as np

RATE = 22050
OUT = pathlib.Path(__file__).resolve().parent.parent / "assets" / "sounds"
rng = np.random.default_rng(7)


def t(seconds: float) -> np.ndarray:
    return np.arange(int(RATE * seconds)) / RATE


def env(x: np.ndarray, attack: float, decay: float) -> np.ndarray:
    """Fast attack, exponential decay."""
    a = np.clip(x / max(attack, 1e-4), 0, 1)
    return a * np.exp(-x / decay)


def tone(freq: float, seconds: float, decay: float, harmonics=(1.0, 0.25, 0.08)) -> np.ndarray:
    x = t(seconds)
    wave_ = sum(amp * np.sin(2 * np.pi * freq * (i + 1) * x) for i, amp in enumerate(harmonics))
    return wave_ * env(x, 0.004, decay)


def noise(seconds: float, smooth: int) -> np.ndarray:
    n = rng.standard_normal(int(RATE * seconds))
    if smooth > 1:
        n = np.convolve(n, np.ones(smooth) / smooth, mode="same")
    return n / (np.abs(n).max() + 1e-9)


def seq(*parts: tuple[float, np.ndarray]) -> np.ndarray:
    """Mixes parts, each starting at its own offset in seconds."""
    length = max(int(start * RATE) + len(p) for start, p in parts)
    out = np.zeros(length)
    for start, p in parts:
        i = int(start * RATE)
        out[i : i + len(p)] += p
    return out


def save(name: str, samples: np.ndarray, gain: float) -> None:
    samples = samples / (np.abs(samples).max() + 1e-9) * gain
    fade = min(len(samples), int(0.006 * RATE))
    samples[-fade:] *= np.linspace(1, 0, fade)
    data = (samples * 32767).astype("<i2").tobytes()
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(data)


def sweep(f0: float, f1: float, seconds: float, decay: float) -> np.ndarray:
    """A tone sliding from one pitch to another."""
    x = t(seconds)
    freq = f1 + (f0 - f1) * np.exp(-x / (seconds * 0.22))
    return np.sin(2 * np.pi * np.cumsum(freq) / RATE) * env(x, 0.002, decay)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    # A card slapped on the pile: a short bright snap over a low thump.
    snap = noise(0.09, 3) * env(t(0.09), 0.001, 0.012)
    thump = tone(140, 0.09, 0.03, (1.0,))
    save("play", snap * 0.7 + thump, 0.55)

    # A card slid off the deck: a soft swish.
    x = t(0.16)
    swish = noise(0.16, 9) * np.sin(np.pi * x / 0.16) ** 2
    save("draw", swish, 0.35)

    # Dealing: a tiny tick per card.
    save("deal", noise(0.035, 2) * env(t(0.035), 0.001, 0.006), 0.3)

    # Your turn: two soft bell notes.
    save("turn", seq((0, tone(659.3, 0.3, 0.12)), (0.09, tone(880.0, 0.32, 0.14))), 0.35)

    # Ochno!: a quick rising arpeggio.
    save(
        "ochno",
        seq(
            (0, tone(1046.5, 0.18, 0.07)),
            (0.07, tone(1318.5, 0.18, 0.07)),
            (0.14, tone(1568.0, 0.3, 0.12)),
        ),
        0.45,
    )

    # Caught: two falling, buzzier notes.
    buzz = (1.0, 0.5, 0.35, 0.2)
    save("catch", seq((0, tone(392.0, 0.16, 0.08, buzz)), (0.12, tone(293.7, 0.24, 0.1, buzz))), 0.45)

    # Round won: a bright four-note run.
    save(
        "win",
        seq(*[(i * 0.08, tone(f, 0.4, 0.16)) for i, f in enumerate([523.3, 659.3, 784.0, 1046.5])]),
        0.45,
    )

    # Round over (someone else won): a soft settling chord.
    save("roundEnd", seq((0, tone(392.0, 0.5, 0.2)), (0, tone(493.9, 0.5, 0.2)), (0.05, tone(587.3, 0.5, 0.2))), 0.3)

    # An emote bubble pops up.
    x = t(0.07)
    save("emote", np.sin(2 * np.pi * (500 + 2500 * x) * x) * env(x, 0.002, 0.02), 0.3)

    # A move was refused.
    save("error", seq((0, tone(220.0, 0.09, 0.04)), (0.1, tone(196.0, 0.12, 0.05))), 0.35)

    # The turn clock is running out.
    save("tick", tone(1760, 0.04, 0.008, (1.0,)), 0.3)


    print(f"Wrote {len(list(OUT.glob('*.wav')))} sounds to {OUT}")


if __name__ == "__main__":
    main()
