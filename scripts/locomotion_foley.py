"""Bake shoe contact cues from the apartment's credited step and paddle recordings."""
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

AUDIO = Path(__file__).resolve().parents[1] / "client/public/audio"
RATE = 32000
SLOT = .48
TIME = np.arange(round(RATE * SLOT)) / RATE


def band(samples, hz, kind):
    return signal.sosfilt(signal.butter(2, hz, btype=kind, fs=RATE, output='sos'), samples)


def read_attack(name):
    rate, pcm = wavfile.read(AUDIO / (name + '.wav'))
    assert rate == RATE and pcm.ndim == 1
    wave = pcm / 32768.
    # Both wood recordings include a quiet shuffle before the heel arrives.
    # A five-millisecond energy window finds contact consistently on each shoe.
    rms = np.sqrt(np.convolve(wave ** 2, np.ones(160) / 160, mode='valid'))
    first = max(0, np.flatnonzero(rms > .15 * rms.max())[0] - 24)
    return wave[first:]


def play(recording, speed=1, offset=0, start=0):
    return np.interp((TIME - offset) * speed + start, np.arange(len(recording)) / RATE,
                     recording, left=0, right=0)


def foley(surface, gesture, side, steps, water, rng):
    run = gesture == 'run'
    push = gesture == 'takeoff'
    land = gesture == 'land'
    attack = (1 - np.exp(-TIME / .0018))
    grain = band(rng.standard_normal(len(TIME)), [740, 3700], 'bandpass')
    if surface == 'water':
        # Recorded displacement supplies the slap and trailing droplets.
        wave = play(water[side], 1.52 if push else 1.16 if land else 1.34)
        if land:
            wave += .56 * play(water[1-side], 1.49, .043)
        if push:
            wave = band(wave, 440, 'highpass') * np.exp(-TIME * 7.5)
        else:
            wave = band(wave, 5200, 'lowpass')
    else:
        speed = 1.20 if push else .86 if land else .99 if run else 1.08
        body = play(steps[side], speed)
        if land:
            # Two shoes seldom hit simultaneously. The second impact is softer
            # and leads into the joint compression visible on landing.
            body += .61 * play(steps[1-side], .98, .039 + .009 * side)
        if push:
            body = .38 * band(body, [200, 1800], 'bandpass')
        if surface == 'rug':
            body = band(body, 680 if run or land else 790, 'lowpass')
        elif surface == 'tile':
            # Short, early kitchen reflections and a hard leather heel tick.
            click = band(grain, 2600, 'highpass') * np.exp(-TIME/.008)
            body = .75 * band(body, 175, 'highpass') + (.45 if not push else .12) * click
            body += .18 * np.r_[np.zeros(380), body[:-380]] + .09 * np.r_[np.zeros(697), body[:-697]]
        else:
            body = band(body, 4800, 'lowpass')
        resonance = {'wood': 122, 'tile': 218, 'rug': 95}[surface] * (1 + .032 * side)
        ring = np.sin(2*np.pi*(resonance*TIME + .62*(1-np.exp(-TIME/.018)))) * np.exp(-TIME/.029)
        wave = body + ring * (.046 if push else .16 if run or land else .074)
        # Leather rolls through the toe after a walk strike. Sprint and
        # push-off bring the brush forward, and landing adds a cloth settle.
        drag = .015 if push else .034 if run else .07 if land else .092
        brush = np.maximum(0,TIME-drag)
        env = (1-np.exp(-brush/.012))*np.exp(-brush/(.047 if push else .028))
        weave = .6 + .4*np.sin(2*np.pi*(44*TIME+8*TIME**2))**2
        wave += grain * env * weave * (.39 if push else .14 if run else .105)
        if surface == 'rug':
            wave = band(wave, 1800, 'lowpass')
    wave = band(wave, 46, 'highpass') * attack * np.clip((SLOT-.012-TIME)/.045,0,1)
    # Preserve the higher crest factor of hard tile, and leave quieter carpet
    # and toe releases perceptibly distinct even on small phone speakers.
    level = {'walk':.104, 'run':.145, 'takeoff':.075, 'land':.168}[gesture]
    level *= {'wood':1, 'rug':.78, 'tile':.96, 'water':1}[surface]
    rms = np.sqrt(np.mean(wave[TIME < .17]**2))
    return .96 * np.tanh(wave * level / max(.005, rms) / .96)


def bake():
    steps = [read_attack('wood-' + foot) for foot in ('left','right')]
    water = [read_attack('paddle-' + side) for side in ('left','right')]
    rng = np.random.default_rng(1962)
    # Keep the ordering and slot length in sync with gaitAudio.js.
    cues = [foley(surface, gesture, foot, steps, water, rng)
            for surface in ('wood','rug','tile','water')
            for gesture in ('walk','run','takeoff','land') for foot in (0,1)]
    pcm = np.rint(np.concatenate(cues) * 32767).astype('<i2')
    wavfile.write(AUDIO / 'shoe-foley.wav', RATE, pcm)


if __name__ == '__main__':
    bake()
