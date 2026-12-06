#!/usr/bin/env python3
"""The demo show's sounds, made from nothing.

    python3 scripts/make-demo-audio.py            writes resources/demo/*.flac

Every sound the demo plays is synthesised here, so the show ships with audio nobody has to
license and anybody can rebuild: music beds that loop without a seam, rain, thunder, a
doorbell, a telephone, a clock. The random numbers are seeded, so a rerun writes the same
sounds. Needs numpy, and ffmpeg for the FLAC encode.
"""
import os
import subprocess
import sys
import tempfile
import wave

import numpy as np

SR = 44100
TAU = 2 * np.pi
rng = np.random.default_rng(1947)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'resources', 'demo')


# ── Building blocks ─────────────────────────────────────────────────────────

def secs(n):
    return np.arange(n) / SR


def midi(note):
    return 440.0 * 2 ** ((note - 69) / 12)


def shaped(x, gain):
    """Filters by a gain curve over frequency. Circular, so a loop stays a loop."""
    spectrum = np.fft.rfft(x, axis=0)
    curve = gain(np.fft.rfftfreq(len(x), 1 / SR))
    if x.ndim == 2:
        curve = curve[:, None]
    return np.fft.irfft(spectrum * curve, n=len(x), axis=0)


def low(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def high(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-6)) ** (2 * order))


def band(lo, hi, order=2):
    return lambda f: high(lo, order)(f) * low(hi, order)(f)


def noise(n, channels=2):
    return rng.standard_normal((n, channels))


def stereo(mono, pan=0.0):
    """-1 is left, 1 is right, equal power."""
    angle = (pan + 1) * np.pi / 4
    return np.stack([mono * np.cos(angle), mono * np.sin(angle)], axis=1)


def place(buffer, sound, at, wrap):
    """Adds a sound into a buffer at a time in seconds. In a loop its tail wraps to the top."""
    start = int(round(at * SR))
    if wrap:
        index = (start + np.arange(len(sound))) % len(buffer)
        np.add.at(buffer, index, sound)
    else:
        end = min(len(buffer), start + len(sound))
        buffer[start:end] += sound[:end - start]


def room(x, seconds, wet, wrap, bright=4500.0):
    """A room around a sound: decaying noise, convolved. In a loop the tail wraps."""
    n = len(x) if wrap else len(x) + int(seconds * SR)
    length = int(seconds * SR)
    impulse = noise(length) * np.exp(-6.9 * np.arange(length) / length)[:, None]
    impulse[: int(0.012 * SR)] = 0
    padded = np.zeros((n, 2))
    padded[:length] = impulse
    padded = shaped(padded, lambda f: high(260, 2)(f) * low(bright, 1)(f))
    padded /= np.sqrt(np.sum(padded ** 2, axis=0))
    dry = np.zeros((n, 2))
    dry[: len(x)] = x
    tail = np.fft.irfft(np.fft.rfft(dry, axis=0) * np.fft.rfft(padded, axis=0), n=n, axis=0)
    return dry + wet * tail


def fade_ends(x, fade_in=0.004, fade_out=0.25):
    out = x.copy()
    a = int(fade_in * SR)
    b = int(fade_out * SR)
    out[:a] *= np.linspace(0, 1, a)[:, None]
    out[-b:] *= np.linspace(1, 0, b)[:, None] ** 2
    return out


def level(x, peak_db):
    return x * (10 ** (peak_db / 20) / np.max(np.abs(x)))


# ── Instruments ─────────────────────────────────────────────────────────────

def piano(note, length, hit=0.7):
    """An electric piano: a tine that barks when struck and settles to a bell."""
    n = int(length * SR)
    t = secs(n)
    f = midi(note)
    bark = 2.4 * hit * np.exp(-t * 5.5) + 0.22
    tone = np.sin(TAU * f * t + bark * np.sin(TAU * f * t))
    tine = 0.10 * hit * np.sin(TAU * f * 7.02 * t) * np.exp(-t * 22)
    env = np.exp(-t * (0.9 + f / 900)) * np.minimum(1, t / 0.004)
    env[-int(0.04 * SR):] *= np.linspace(1, 0, int(0.04 * SR))
    return (tone + tine) * env * hit


def bass(note, length):
    n = int(length * SR)
    t = secs(n)
    f = midi(note)
    tone = np.sin(TAU * f * t) + 0.25 * np.sin(TAU * 2 * f * t) * np.exp(-t * 6)
    env = np.minimum(1, t / 0.008) * np.exp(-t * 1.6)
    env[-int(0.05 * SR):] *= np.linspace(1, 0, int(0.05 * SR))
    return tone * env


def kick():
    t = secs(int(0.32 * SR))
    pitch = 46 + 95 * np.exp(-t * 38)
    return np.sin(TAU * np.cumsum(pitch) / SR) * np.exp(-t * 13)


def hat(length=0.05):
    n = int(length * SR)
    return shaped(noise(n, 1)[:, 0], high(7500, 3)) * np.exp(-secs(n) * (3.2 / length))


def clap():
    n = int(0.22 * SR)
    t = secs(n)
    body = shaped(noise(n, 1)[:, 0], band(900, 3200, 2))
    env = sum(np.exp(-np.maximum(0, t - d) * 60) * (t >= d) for d in (0.0, 0.011, 0.023)) / 3
    return body * (env + 0.6 * np.exp(-t * 22))


def bell(f, length, partials):
    """Struck metal: partials that are not harmonics, the high ones dying first."""
    n = int(length * SR)
    t = secs(n)
    out = np.zeros(n)
    for ratio, amp, decay in partials:
        out += amp * np.sin(TAU * f * ratio * t + rng.uniform(0, TAU)) * np.exp(-t * decay)
    release = max(1, int(n * 0.25))
    out[-release:] *= np.linspace(1, 0, release) ** 2
    return out * np.minimum(1, t / 0.002)


# ── Music ───────────────────────────────────────────────────────────────────

def bed(tempo, bars, drums, bright):
    """A four-bar bed that loops: chords, a bass under them, a line over them."""
    beat = 60 / tempo
    n = int(round(len(bars) * 4 * beat * SR))
    mix = np.zeros((n, 2))
    for bar, (chord, root, line) in enumerate(bars):
        at = bar * 4 * beat
        for hit_at, hit in ((0, 0.72), (2.5, 0.5)):
            for i, note in enumerate(chord):
                pan = -0.45 + 0.9 * i / max(1, len(chord) - 1)
                strum = i * (0.006 if drums else 0.014)
                place(mix, stereo(piano(note, beat * 3.2, hit) * 0.5, pan), at + hit_at * beat + strum, True)
        place(mix, stereo(bass(root, beat * 2.2) * 0.9), at, True)
        place(mix, stereo(bass(root + (12 if drums else 7), beat * 1.3) * 0.6), at + 2.5 * beat, True)
        for step, note in line:
            place(mix, stereo(piano(note, beat * 2.4, bright) * 0.55, 0.25), at + step * beat, True)
        for eighth in range(8):
            accent = 0.16 if eighth % 2 else 0.07
            if not drums:
                accent *= 0.45
            place(mix, stereo(hat() * accent, 0.35 if eighth % 2 else -0.2), at + eighth * beat / 2, True)
        if drums:
            for b in range(4):
                place(mix, stereo(kick() * 1.1), at + b * beat, True)
            for b in (1, 3):
                place(mix, stereo(clap() * 0.5, -0.1), at + b * beat, True)
    return room(mix, 1.8, 0.16 if drums else 0.3, True)


HOUSE = [  # D major, unhurried: the room filling up
    ([50, 54, 57, 61, 64], 38, [(1, 73), (2, 76), (3.5, 78)]),
    ([47, 50, 54, 57, 61], 35, [(1, 76), (2.5, 73), (3.5, 69)]),
    ([43, 47, 50, 54, 57], 43, [(1, 71), (2, 74), (3.5, 78)]),
    ([45, 50, 52, 55, 59], 45, [(1, 76), (2.5, 74), (3.5, 71)]),
]
INTERVAL = [  # C major, a little quicker: drinks at the bar
    ([53, 57, 60, 64], 41, [(0.5, 72), (1.5, 76), (2.5, 79), (3.5, 76)]),
    ([52, 55, 59, 62], 40, [(0.5, 71), (1.5, 74), (2.5, 79), (3.5, 74)]),
    ([50, 53, 57, 60], 38, [(0.5, 69), (1.5, 72), (2.5, 77), (3.5, 72)]),
    ([43, 53, 55, 59], 43, [(0.5, 67), (1.5, 71), (2.5, 74), (3.5, 77)]),
]
BOWS = [  # bright and square: the cast coming back on
    ([60, 64, 67, 72], 36, [(0, 84), (1.5, 79), (2.5, 76), (3, 79)]),
    ([60, 65, 69, 72], 41, [(0, 84), (1.5, 81), (2.5, 77), (3, 81)]),
    ([57, 60, 64, 69], 33, [(0, 81), (1.5, 76), (2.5, 72), (3, 76)]),
    ([59, 62, 67, 71], 43, [(0, 83), (1.5, 79), (2.5, 74), (3, 86)]),
]


def scene_change():
    """A rising figure that lands on a held chord: lights down, furniture moving."""
    mix = np.zeros((int(6.5 * SR), 2))
    for i, note in enumerate([50, 57, 62, 66, 69, 73, 76]):
        place(mix, stereo(piano(note, 3.5, 0.55 + i * 0.04) * 0.6, -0.5 + i / 6), i * 0.17, False)
    for i, note in enumerate([38, 50, 57, 61, 66, 76]):
        place(mix, stereo(piano(note, 4.6, 0.8) * 0.55, -0.4 + i * 0.16), 1.35 + i * 0.012, False)
    return fade_ends(room(mix, 2.6, 0.4, False), fade_out=1.6)


# ── The weather, and the house ──────────────────────────────────────────────

def rain():
    """Steady rain on a window. Loops."""
    n = 9 * SR
    wash = shaped(noise(n), lambda f: band(500, 9000, 1)(f) * (1 + 1.5 * np.exp(-((f - 2600) / 1800) ** 2)))
    drops = np.zeros((n, 2))
    count = 9 * 55
    drops[rng.integers(0, n, count), rng.integers(0, 2, count)] = rng.uniform(0.2, 1.0, count) ** 3
    k = int(0.004 * SR)
    kernel = np.zeros((n, 2))
    kernel[:k] = noise(k) * np.exp(-secs(k) * 900)[:, None]
    drops = np.fft.irfft(np.fft.rfft(drops, axis=0) * np.fft.rfft(shaped(kernel, band(1800, 7000, 2)), axis=0), n=n, axis=0)
    t = secs(n)
    swell = 1 + 0.12 * np.sin(TAU * t * 2 / 9) + 0.07 * np.sin(TAU * t * 5 / 9 + 1.3)
    mix = (wash / np.std(wash) + 1.1 * drops / np.std(drops)) * swell[:, None]
    # The loudest drops are held back, so the level is the rain's and not one drop's.
    return np.tanh(mix / 4.5)


def thunder():
    """A crack overhead, then the roll going away."""
    n = int(8.5 * SR)
    t = secs(n)
    crack_env = sum(a * np.exp(-np.maximum(0, t - d) * r) * (t >= d)
                    for d, a, r in ((0.12, 1.0, 9), (0.33, 0.6, 7), (0.61, 0.45, 5), (1.05, 0.3, 4)))
    crack = shaped(noise(n), band(120, 2400, 1)) * crack_env[:, None]
    lumps = np.abs(shaped(noise(n, 1)[:, 0], low(1.3, 2)))
    lumps /= np.max(lumps)
    roll_env = np.minimum(1, t / 0.25) * np.exp(-t * 0.42) * (0.45 + 0.55 * lumps)
    roll = shaped(noise(n), low(95, 2)) * roll_env[:, None]
    mid = shaped(noise(n), band(60, 420, 1)) * (np.exp(-t * 0.9) * (0.5 + 0.5 * lumps))[:, None]
    mix = crack / np.max(np.abs(crack)) * 0.75 + roll / np.max(np.abs(roll)) + mid / np.max(np.abs(mid)) * 0.5
    return fade_ends(room(mix, 3.0, 0.5, False, bright=1800.0), fade_out=2.5)


CHIME = [(1, 1.0, 2.4), (2.756, 0.34, 4.5), (5.404, 0.1, 9.0), (8.933, 0.04, 14.0)]


def doorbell():
    mix = np.zeros((int(2.9 * SR), 2))
    place(mix, stereo(bell(659.25, 2.4, CHIME), -0.12), 0.02, False)
    place(mix, stereo(bell(523.25, 2.2, CHIME), 0.12), 0.62, False)
    return fade_ends(room(mix, 0.9, 0.12, False), fade_out=0.5)


def phone():
    """A telephone with a real bell in it: ring ring, and a breath before the next. Loops."""
    n = 3 * SR
    mix = np.zeros((n, 2))
    gongs = (
        [(1, 1.0, 16), (2.31, 0.5, 22), (3.86, 0.3, 30), (5.2, 0.12, 40)],
        [(1, 1.0, 16), (2.42, 0.45, 22), (4.05, 0.25, 30), (5.6, 0.1, 40)],
    )
    for burst in (0.0, 0.6):
        for strike in range(int(0.4 * 50)):
            which = strike % 2
            hit = bell((1310, 1580)[which], 0.35, gongs[which]) * rng.uniform(0.85, 1.0)
            place(mix, stereo(hit, (-0.15, 0.15)[which]), burst + strike / 50, True)
    return room(mix, 0.5, 0.08, True)


TOWER = [(0.5, 0.55, 0.45), (1.0, 1.0, 0.7), (1.19, 0.7, 1.0), (1.5, 0.35, 1.5),
         (2.0, 0.75, 1.9), (2.51, 0.3, 2.8), (3.01, 0.22, 3.6), (4.17, 0.1, 5.5)]


def clock():
    """Three strokes of a clock somewhere in the house."""
    mix = np.zeros((int(10.2 * SR), 2))
    for stroke in range(3):
        strike = bell(246.94, 6.5, TOWER)
        thud = shaped(noise(int(0.03 * SR), 1)[:, 0], band(300, 2500, 1)) * np.exp(-secs(int(0.03 * SR)) * 160)
        strike[: len(thud)] += 0.5 * thud
        place(mix, stereo(strike), 0.05 + stroke * 1.7, False)
    return fade_ends(room(mix, 2.2, 0.3, False, bright=2600.0), fade_out=2.0)


# ── Out to disk ─────────────────────────────────────────────────────────────

def write(name, sound, peak_db):
    sound = level(sound, peak_db)
    pcm = np.clip(np.round(sound * 32767), -32768, 32767).astype('<i2')
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, 'sound.wav')
        with wave.open(wav, 'wb') as out:
            out.setnchannels(2)
            out.setsampwidth(2)
            out.setframerate(SR)
            out.writeframes(pcm.tobytes())
        target = os.path.join(OUT, name + '.flac')
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'flac', '-compression_level', '12',
             '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', target],
            check=True)
    print(f'{name}.flac  {len(sound) / SR:5.2f}s  {os.path.getsize(target) / 1024:6.0f} KB')


def main():
    write('house-music', bed(72, HOUSE, False, 0.5), -7)
    write('interval-music', bed(92, INTERVAL, False, 0.6), -7)
    write('bows', bed(118, BOWS, True, 0.75), -4)
    write('scene-change', scene_change(), -5)
    write('rain', rain(), -5)
    write('thunder', thunder(), -2)
    write('doorbell', doorbell(), -6)
    write('phone', phone(), -7)
    write('clock', clock(), -6)


if __name__ == '__main__':
    sys.exit(main())
