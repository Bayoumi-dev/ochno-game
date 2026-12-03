"""Builds the domino sounds from CC0 recordings into assets/sounds/.

Uses the tools (and the sound-sources folder) of make-fight-sounds.py. Re-run after changing a
recipe:

    python apps/mobile/scripts/make-domino-sounds.py [folder with the full sound packs]
"""

import importlib.util
import pathlib

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("fight_sounds", HERE / "make-fight-sounds.py")
tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tools)
tools.OUT = HERE.parent / "assets" / "sounds"
hit, mix, high, low, band, swoosh, save = (
    tools.hit,
    tools.mix,
    tools.high,
    tools.low,
    tools.band,
    tools.swoosh,
    tools.save,
)

ROCK = "breaking/bfh1_rock_hit_01.ogg"
WOOD = "breaking/bfh1_wood_hit_01.ogg"
KNOCK = "sfx100b/sfx100v2_wood_hit_02.ogg"
TABLE = "sfx100/wooden_03.ogg"


def clack(rate: float, table: float) -> np.ndarray:
    """A tile set down on the table: a hard click, then the wood under it."""
    return mix(
        (1, high(hit(ROCK, 0.06, rate), 700)),
        (0.8, hit(WOOD, 0.1, rate * 1.15), 0.003),
        (0.55 * table, low(hit(TABLE, 0.14, 0.95), 1800), 0.004),
    )


if __name__ == "__main__":
    how = {"room": 0.12, "drive": 1.4, "tail": 0.06}
    for i, (rate, table) in enumerate(((1.0, 1.0), (1.1, 0.8), (0.92, 1.15))):
        save(f"domino{i + 1}", clack(rate, table), loud=0.3, **how)
    # Slid off the pile and picked up.
    save("dominoDraw", mix((0.5, swoosh(0.16, 0.09, 700, 2600, 1.4)), (0.8, high(hit(ROCK, 0.05, 1.25), 900), 0.1)), loud=0.2, **how)
    # Two knocks on the table: a pass.
    save("dominoPass", mix((1, hit(KNOCK, 0.14, 1.0)), (0.85, hit(KNOCK, 0.14, 1.06), 0.15)), loud=0.3, **how)
    # The tiles stirred face down.
    rng = np.random.default_rng(5)
    parts = []
    at = 0.0
    while at < 1.05:
        loud = np.sin(np.pi * min(1, at / 1.1) ** 0.8)
        parts.append((0.25 + 0.75 * loud * rng.random(), high(hit(ROCK, 0.05, 0.9 + 0.5 * rng.random()), 800), at))
        parts.append((0.3 * loud, hit(WOOD, 0.07, 1 + 0.4 * rng.random()), at + 0.005))
        at += 0.018 + 0.04 * rng.random()
    save("dominoShuffle", mix(*parts), loud=0.2, **how)
