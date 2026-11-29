"""Fit the brothers' jackets under the narrow hanging tails of their scarves."""
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

from .surfaces import between


def neckerchief(name, front, side, anatomy):
    if name not in ('toto', 'joel'):
        return lambda points: 0

    # The side silhouette includes the loose scarf. Its depth belongs only to
    # the ochre/rust pixels in the frontal view, not the entire jacket ring.
    def cloth(rgb):
        red, green, blue = np.moveaxis(rgb.astype(float), -1, 0)
        if name == 'toto':
            return (red > blue + 22) & (green > blue + 9)
        return (red > 1.42 * green + 6) & (red > blue + 22)

    scarf_front = gaussian_filter(cloth(front.rgb).astype(float), 2.3)
    scarf_side = cloth(side.rgb)
    widths = np.zeros(len(side.rows))
    for row, spans in enumerate(side.rows):
        y = row / (len(widths)-1)
        if anatomy.chin+.012 < y < anatomy.shoulder+.08:
            x = spans[0][0]-side.x0
            strip = scarf_side[round(y*side.height), x:x+50]
            jacket = np.flatnonzero(~strip[:-2] & ~strip[1:-1] & ~strip[2:])
            if jacket.size:
                widths[row] = jacket[0]/side.height
    widths = gaussian_filter1d(widths, 3)
    levels = np.linspace(0, 1, len(widths))
    origin = np.mean([np.mean(span[0]) for span in side.rows[int(.82*len(widths)):int(.85*len(widths))]])
    edge = gaussian_filter1d(np.array([(origin-span[0][0])/side.height for span in side.rows]), 2)

    def shift(points):
        x, y, z = points.T
        level = 1-y
        mask = (level > anatomy.chin+.008) & (level < anatomy.shoulder+.09)
        result = np.zeros_like(level)
        if mask.any():
            v = level[mask]
            scarf = map_coordinates(scarf_front, [v*front.height, front.center+x[mask]*front.height-front.x0], order=1, mode='nearest')
            # Close to the chest midline the fabric can drape forward. Across
            # the lapels, ease it into the coat and leave the sleeves alone.
            distance = np.interp(v,levels,edge)-z[mask]
            facing = 1-between(distance,.004,.050)
            result[mask] = -np.interp(v,levels,widths)*facing*(1-.72*scarf)
        return result
    return shift
