"""Render the eight-second landing illustration loop from the original artwork.

From the repository root: python3 scripts/landing_voyage/render.py
Dependencies: Pillow, NumPy, SciPy, and FFmpeg with libx264. Use --ffmpeg for
an FFmpeg executable outside PATH. Encoding streams directly to an MP4 file.
"""

import argparse
import math
import os
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, spline_filter

from subjects import prepare_subjects
from water import prepare_water


SCRIPT_DIR = Path(__file__).resolve().parent
ART = SCRIPT_DIR.parents[1] / 'client' / 'public' / 'art'
FPS = 30
FRAMES = 8 * FPS


def prepare_frames(source):
    with Image.open(source) as image:
        rgb = np.asarray(image.convert('RGB'))
    height, width = rgb.shape[:2]
    if (width, height) != (1672, 941):
        raise ValueError('Motion mattes are registered to the 1672 × 941 title illustration.')
    y, x = np.indices((height, width), dtype=np.float32)
    subjects = prepare_subjects(x, y)
    water = prepare_water(x, y)
    # Preserve fine brushwork during fractional-pixel motion. Prefilter the
    # original channels once, then sample each through the same displacement.
    channels = [spline_filter(rgb[..., i], order=3, mode='mirror', output=np.float32)
                for i in range(3)]
    coords = np.empty((2, height, width), dtype=np.float32)
    frame = np.empty_like(rgb)
    shaded = np.empty(rgb.shape, dtype=np.float32)

    def render(phase):
        subject_x, subject_y, coverage = subjects(phase)
        water_x, water_y, light = water(phase)
        exposed = 1.0 - coverage
        for dest, source_coord, surface, foreground in (
            (coords[0], y, water_y, subject_y), (coords[1], x, water_x, subject_x)
        ):
            np.multiply(surface, exposed, out=dest)
            dest += foreground
            dest += source_coord
        for i, channel in enumerate(channels):
            map_coordinates(channel, coords, output=frame[..., i], order=3,
                            mode='mirror', prefilter=False)
        gain = 1.0 + light * exposed
        np.multiply(frame, gain[..., None], out=shaded)
        np.rint(shaded, out=shaded)
        np.clip(shaded, 0, 255, out=shaded)
        np.copyto(frame, shaded, casting='unsafe')
        # H.264 4:2:0 needs even dimensions. Crop only the final source row.
        return frame[:-1]
    return render


def encode(executable, target):
    render = prepare_frames(ART / 'golden-voyage.webp')
    # Keep intermediate media outside Vite's public directory. Custom
    # destinations may be on other drives, so stage next to those outputs.
    staging_dir = target.parent
    if staging_dir.resolve() == ART and staging_dir.stat().st_dev == SCRIPT_DIR.stat().st_dev:
        staging_dir = SCRIPT_DIR
    with NamedTemporaryFile(dir=staging_dir, prefix='.voyage-', suffix='.mp4', delete=False) as temp:
        staging = Path(temp.name)
    try:
        command = [
            executable, '-hide_banner', '-loglevel', 'error', '-y',
            '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '1672x940',
            '-r', str(FPS), '-i', 'pipe:0', '-an', '-sn', '-dn',
            '-vf', 'scale=iw:ih:in_range=full:out_range=tv:out_color_matrix=bt709,setsar=1',
            '-c:v', 'libx264', '-preset', 'slow', '-threads', '3', '-crf', '18',
            '-maxrate', '2900k', '-bufsize', '2600k', '-g', str(FRAMES),
            '-sc_threshold', '0', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709',
            '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1',
            '-movflags', '+faststart', str(staging)
        ]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
            for i in range(FRAMES):
                # The endpoint is sampled on the following loop, never twice.
                frame = render(math.tau * i / FRAMES)
                encoder.stdin.write(memoryview(frame).cast('B'))
                if i % FPS == 0:
                    print(f'Rendering second {1 + i // FPS} / {FRAMES // FPS}', flush=True)
            encoder.stdin.close()
            if encoder.wait():
                raise RuntimeError('FFmpeg could not encode the landing artwork.')
        staging.chmod(0o644)
        staging.replace(target)
        print(f'{target} ({target.stat().st_size:,} bytes)')
    finally:
        staging.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ART / 'golden-voyage-motion.mp4')
    parser.add_argument('--ffmpeg', default=os.environ.get('FFMPEG', 'ffmpeg'))
    args = parser.parse_args()
    encode(args.ffmpeg, args.output)
