"""Render the four original Malayalam TV mixes and their picture-edit timings.

python scripts/television_audio.py /path/to/piper/models
Requires Piper, ONNX Runtime, NumPy, SciPy and libsndfile with MP3 support.
"""
import argparse
import json
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt
import soundfile as sf

from malayalam_speech import load_voice, render_line
from voices import cues

ROOT = Path(__file__).resolve().parents[1]
AUDIO = ROOT / "client/public/audio"
HZ = 22050
# Each entry is one editorial beat. Pauses between sentences and changes of
# speaker belong to the performance and remain on the same clock as the picture.
RUNNING_ORDER = {
    "news": [
        ("opening", "meera", 1.02, ["നമസ്കാരം.", "സായാഹ്ന വാർത്തകളിലേക്ക് സ്വാഗതം."]),
        ("books", "meera", .99, ["നഗരത്തിലെ വായനശാലയിൽ കുട്ടികളുടെ പുസ്തകമേള തുടങ്ങി.",
                                "കഥ വായിച്ചും ചിത്രങ്ങൾ വരച്ചും കുട്ടികൾ ആദ്യദിനം ആഘോഷിച്ചു."]),
        ("kites", "meera", 1.00, ["ഇനി കടപ്പുറത്തെ കാഴ്ചകൾ.", "കടൽക്കാറ്റിൽ വർണ്ണപ്പട്ടങ്ങൾ ഉയർന്നു. കാഴ്ച കാണാൻ ഒട്ടേറെ കുടുംബങ്ങൾ തീരത്തെത്തി."]),
        ("weather", "meera", 1.04, ["ഇനി കാലാവസ്ഥ.", "വൈകിട്ടോടെ തീരപ്രദേശങ്ങളിൽ നേരിയ മഴയ്ക്ക് സാധ്യതയുണ്ട്.",
                                  "വാർത്തകൾ ഇവിടെ അവസാനിക്കുന്നു. നമസ്കാരം."]),
    ],
    "cartoon": [
        ("rain", "meera", .95, ["അയ്യോ! എന്റെ കൂട് വെള്ളത്തിൽ വീണേ!", "ആരെങ്കിലും ഒന്നു സഹായിക്കാമോ?"]),
        ("rescue", "arjun", .93, ["പേടിക്കേണ്ട കുഞ്ഞിക്കിളീ!", "മാർസുപിലാമി വാൽ നീട്ടി. ദാ, നിന്റെ കൂട് തിരികെ കിട്ടി!"]),
        ("fledglings", "meera", .94, ["ഹായ്! എന്തു രസം!", "ഇനി മഴയത്ത് നമുക്കൊന്നിച്ചു പാടാം!"]),
    ],
    "culture": [
        ("welcome", "arjun", 1.04, ["കലാവേദിയിലേക്ക് സ്വാഗതം.", "ഇന്ന് മോഹിനിയാട്ട വേദിയിൽ ഒരു കൈമുദ്രയുടെ കഥ."]),
        ("mudra", "meera", 1.09, ["വിരലുകൾ പതുക്കെ വിടർത്തൂ. ഒരു താമര വിടരുന്നതു കണ്ടോ?", "ഇനി എന്റെ കൈകൾ ശ്രദ്ധിക്കൂ."]),
        ("rhythm", "meera", 1.06, ["ഈ ചുവടിനൊപ്പം താളം കേൾക്കാം.", "കണ്ണും കൈയും ചേരുമ്പോഴാണ് കഥയ്ക്ക് ജീവൻ വരുന്നത്."]),
    ],
    "nature": [
        ("dawn", "arjun", 1.10, ["കുട്ടനാട്ടിൽ പുലരി തെളിയുകയാണ്.", "കായലിനു മുകളിൽ മഞ്ഞിന്റെ നേർത്തൊരു പാളി."]),
        ("boat", "arjun", 1.09, ["അകലെ ഒരു വള്ളം വരുന്നു.", "തുഴ വെള്ളത്തിൽ തൊടുന്ന ശബ്ദം മാത്രം. ഒന്ന് കേട്ടു നോക്കൂ."]),
        ("shoreline", "arjun", 1.08, ["കരയിലെ ചില്ലയിൽ ഒരു പൊന്മാൻ.", "ഒരു നിമിഷം കൊണ്ട് അത് വെള്ളത്തിലേക്ക് ഊളിയിട്ടു."]),
    ],
}
IDENTS = {"news": [50, 57, 62, 64, 69], "cartoon": [71, 78, 75, 83],
          "culture": [57, 64, 69], "nature": [62, 69, 76]}


def silence(seconds):
    return np.zeros(round(seconds * HZ))


def render_script(voices, channel):
    parts = [silence(1.45 if channel == "news" else 1.08)]
    segments = []
    for beat, role, tempo, lines in RUNNING_ORDER[channel]:
        start = sum(map(len, parts))
        for line in lines:
            pcm = render_line(voices[role], line, tempo, pause=.20 if channel == 'news' else .23)
            # Remove rumble, level each spoken phrase, gently round the louder peaks.
            pcm = sosfilt(butter(2, 73, btype="highpass", fs=HZ, output="sos"), pcm)
            pcm *= .195 / max(.02, np.sqrt(np.mean(pcm**2)))
            pcm = .93*np.tanh(pcm/.93)
            ramp = np.linspace(0, 1, round(.005*HZ))
            pcm[:len(ramp)] *= ramp
            pcm[-len(ramp):] *= ramp[::-1]
            parts.extend((pcm, silence(.24 if channel == "news" else .29)))
        end = sum(map(len, parts))-len(parts[-1])
        segments.append({"id": beat, "start": round(start/HZ, 3), "end": round(end/HZ, 3)})
        parts.append(silence(.96 if beat == "boat" else .37))
    parts.append(silence(1.15))
    return np.concatenate(parts), segments


def layer(mix, at, sound):
    start = round(HZ*at)
    count = min(len(sound), len(mix)-start)
    if start >= 0 and count > 0:
        mix[start:start+count] += sound[:count]


def note(midi, seconds, decay=3.6, partials=(1., .32, .16)):
    t = np.arange(round(HZ*seconds))/HZ
    phase = 2*np.pi*440*2**((midi-69)/12)*t
    env = (1-np.exp(-90*t))*np.exp(-t*decay)
    # Damp the final 25ms independently of note length at the edit.
    env *= np.minimum(1, (seconds-t)*40)
    return env*sum(gain*np.sin(harmonic*phase) for harmonic, gain in enumerate(partials, 1))


def bird_note(up, down):
    t = np.arange(round(.19*HZ))/HZ
    phase = 2*np.pi*(up*t+(down-up)*t*t/(2*.19))
    return np.sin(phase)*np.sin(np.pi*t/.19)**2


def mix_programme(channel, speech, segments):
    bed = np.zeros_like(speech)
    duration = len(speech)/HZ
    t = np.arange(len(speech))/HZ
    rng = np.random.default_rng(412)
    noise = rng.standard_normal(len(speech))
    for start in (0, duration-1.25):
        for i, pitch in enumerate(IDENTS[channel]):
            layer(bed, start+i*.137, .105*note(pitch, .63))
        if channel == "news":
            layer(bed, start+.04, .09*note(38, .86, 3., (1., .61, .19)))
            sweep_t = np.arange(round(.32*HZ))/HZ
            air = sosfilt(butter(2, [1100, 4200], btype="bandpass", fs=HZ, output="sos"),
                          noise[:len(sweep_t)])
            layer(bed, start+.35, .058*air*np.sin(np.pi*sweep_t/.32)**2)
    if channel == "cartoon":
        leaves = sosfilt(butter(2, [1600, 5800], btype="bandpass", fs=HZ, output="sos"), noise)
        bed += .006*leaves*(.62+.3*np.sin(.8*t))
        for start in (1.2, segments[1]["start"]+.55, segments[2]["start"]-.37):
            layer(bed, start, .05*bird_note(2350, 3280))
            layer(bed, start+.23, .045*bird_note(3100, 2010))
        for i in range(8):
            layer(bed, segments[1]["start"]-.57+i*.08, .027*note(64+i, .25, 9.))
    elif channel == "culture":
        # A sustained shruti and hand-drum response leave space around the dancer's voice.
        for i, at in enumerate(np.arange(.9, duration-1.3, .88)):
            layer(bed, at, .024*note((57, 52, 57, 45)[i%4], 2.35, 1.50, (1., .55, .32, .19)))
        for i, at in enumerate(np.arange(segments[-1]["start"]-.33, duration-1.2, .33)):
            layer(bed, at, .067*note((38, 56, 48, 56)[i%4], .23, 18., (1., .36, .18)))
            if i%2 == 0:
                layer(bed, at+.014, .020*note(94, .14, 25., (1., .22, .55)))
    elif channel == "nature":
        water = sosfilt(butter(2, [350, 1900], btype="bandpass", fs=HZ, output="sos"), noise)
        bed += .016*water*(.8+.3*np.sin(2*np.pi*.37*t))
        for start in (3.1, segments[1]["start"]-.7, segments[2]["end"]-.5):
            layer(bed, start, .036*bird_note(2350, 3200))
            layer(bed, start+.31, .031*bird_note(2750, 2150))
        stroke, sr = sf.read(AUDIO / "paddle-left.wav")
        stroke = np.interp(np.arange(0, len(stroke), sr/HZ), np.arange(len(stroke)), stroke)
        for at in (segments[1]["start"]+.6, segments[1]["end"]-.3):
            layer(bed, at, stroke*.33)
    # Short fades at both ends prevent a discontinuity as the TV broadcast loops.
    mix = bed + speech
    ramp = np.linspace(0, 1, round(.035*HZ))
    mix[:len(ramp)] *= ramp
    mix[-len(ramp):] *= ramp[::-1]
    mix *= min(.88 / np.max(abs(mix)), .145 / np.sqrt(np.mean(mix**2)))
    return mix


def bake(directory):
    voices = {name: load_voice(directory, name) for name in ('meera', 'arjun')}
    if any(voice.config.sample_rate != HZ for voice in voices.values()):
        raise ValueError("Expected 22.05 kHz Malayalam voices")
    timings = {}
    for channel in RUNNING_ORDER:
        speech, segments = render_script(voices, channel)
        mix = mix_programme(channel, speech, segments)
        path = AUDIO / f"tv-{channel}.mp3"
        sf.write(path, mix, HZ, format="MP3", bitrate_mode="VARIABLE", compression_level=.38)
        timings[channel] = {"duration": round(len(mix)/HZ, 4), "segments": segments}
        if channel == "news":
            timings[channel].update(rate=25, mouth=cues(speech, HZ))
        print(channel, timings[channel]["duration"], segments, flush=True)
    (ROOT/"client/src/game/audio/tv-programme-cues.json").write_text(json.dumps(timings, indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path)
    bake(parser.parse_args().models)
