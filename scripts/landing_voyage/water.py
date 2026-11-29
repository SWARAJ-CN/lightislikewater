"""Animate the painted water plane in golden-voyage.webp using inverse warps."""

import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


SOURCE_WIDTH, SOURCE_HEIGHT = 1672, 941
SCALE = SOURCE_WIDTH / 1000


def _water_matte():
    # Coordinates were traced on a 1000-pixel-wide view of the original.
    # The slats are separate shapes so light can pass through the chair back.
    shore = [(0,393),(176,358),(214,324),(249,312),(317,301),(386,292),
             (440,286),(489,276),(537,276),(552,269),(596,270),(624,265),
             (662,267),(827,267),(875,263),(945,265),(1000,272),
             (1000,565),(0,565)]
    furniture = [
        # Left sofa and partially submerged arm.
        [(0,241),(103,266),(108,320),(145,318),(173,322),(193,329),
         (204,340),(206,352),(200,361),(193,365),(187,387),(190,411),
         (186,434),(181,454),(182,470),(164,480),(145,480),(136,463),
         (91,463),(32,473),(0,474)],
        # Three floating books, from the near corner to the fireplace.
        [(206,446),(265,430),(279,429),(362,451),(364,456),(359,460),
         (358,472),(363,476),(362,480),(306,497),(296,498),(211,473)],
        [(233,357),(252,351),(268,351),(300,359),(299,365),(297,366),
         (298,375),(267,385),(232,376)],
        [(495,309),(504,306),(522,307),(527,311),(526,318),(501,321),(493,316)],
        # Chair crown, uprights, back rails, seat and front leg at waterline.
        [(320,278),(326,277),(333,281),(346,273),(362,269),(378,267),
         (391,270),(393,278),(382,282),(369,281),(350,286),(335,297),(330,300)],
        [(319,278),(326,277),(354,346),(351,355),(345,353)],
        [(385,271),(392,270),(415,347),(411,351),(406,345)],
        [(342,287),(348,284),(374,350),(369,354)],
        [(351,284),(357,283),(380,335),(375,340)],
        [(361,281),(368,280),(389,331),(383,335)],
        [(372,279),(377,278),(397,328),(391,333)],
        [(345,340),(401,321),(404,329),(350,348)],
        [(367,346),(402,337),(450,329),(457,330),(460,343),
         (449,349),(412,356),(379,358),(371,354)],
        [(402,347),(410,345),(419,368),(415,374),(411,367)],
        [(450,336),(457,335),(465,354),(462,361),(457,356)],
    ]
    fish = [
        # Fish breaking the surface near the mantel and the far window.
        [(461,296),(465,288),(469,279),(484,274),(492,276),(488,282),
         (477,286),(472,293),(470,300),(466,297)],
        [(911,243),(921,240),(935,241),(950,248),(958,261),(959,271),
         (952,270),(944,257),(928,253),(918,249)],
        # Submerged carp, including their soft fins and forked tails.
        [(290,392),(306,394),(318,395),(329,398),(341,404),(344,410),
         (337,413),(325,410),(315,408),(307,409),(304,402)],
        [(498,363),(511,362),(521,357),(532,355),(546,357),(558,363),
         (556,368),(546,370),(537,367),(527,370),(520,367),(510,369)],
        [(556,338),(566,335),(573,330),(584,326),(591,328),(588,334),
         (579,338),(567,340)],
        [(399,436),(411,426),(423,419),(443,415),(462,411),(478,411),
         (483,416),(480,422),(469,428),(467,436),(463,436),(461,431),
         (449,434),(440,442),(435,441),(438,434),(425,435),(414,443),
         (420,451),(408,450),(403,446),(406,437)],
        [(486,436),(502,444),(523,451),(538,458),(557,458),(567,453),
         (583,453),(605,458),(621,468),(640,478),(650,490),(659,501),
         (662,511),(656,517),(647,518),(633,512),(616,509),(598,515),
         (583,514),(573,519),(564,517),(578,507),(589,501),(579,494),
         (565,487),(555,478),(541,474),(529,471),(516,478),(497,477),
         (512,468),(520,465),(501,455)],
    ]
    canvas = Image.new("L", (SOURCE_WIDTH, SOURCE_HEIGHT))
    draw = ImageDraw.Draw(canvas)
    for outline, color in [(shore, 255)] + [(p, 0) for p in furniture + fish]:
        draw.polygon([(round(x*SCALE), round(y*SCALE)) for x, y in outline], fill=color)
    feathered = canvas.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(3))
    return np.minimum(np.asarray(canvas), np.asarray(feathered))


def prepare_water(x, y):
    """Cache spatial wave modes. sample(phase) returns source-pixel dx, dy, gain."""
    x, y = np.broadcast_arrays(x, y)
    index_x = np.clip(np.rint(x).astype(np.int32), 0, SOURCE_WIDTH - 1)
    index_y = np.clip(np.rint(y).astype(np.int32), 0, SOURCE_HEIGHT - 1)
    matte = _water_matte()[index_y, index_x]
    rows = np.flatnonzero(np.any(matte > 0, axis=1))
    if not rows.size:
        return lambda phase: tuple(np.zeros(x.shape, dtype=np.float32) for _ in range(3))

    band = slice(rows[0], rows[-1] + 1)
    weight = matte[band].astype(np.float32) / 255
    u = x[band].astype(np.float32) / SCALE
    v = y[band].astype(np.float32) / SCALE
    # Distance below the vanishing line controls spacing as well as amplitude.
    # A logarithmic phase makes the rear ripples thin and the foreground swells broad.
    distance = np.maximum(v - (267 - .028*(u-520)), 0)
    perspective = np.log1p(distance / 27)
    depth = np.minimum(distance / 279, 1)
    east = 1 / (1 + np.exp((723-u) / 56))
    pane = np.exp(-((u - (875 - .42*distance)) / (46 + .10*distance))**2)
    modes = {}

    def mode(cycles, angle, dx, dy, glint):
        # Keep spatial sine/cosine only. Each frame needs just six scalar trig
        # evaluations, irrespective of pixel count or the number of wave trains.
        if cycles not in modes:
            modes[cycles] = tuple(np.zeros((3, *weight.shape), np.float32) for _ in range(2))
        even, odd = modes[cycles]
        sine = np.sin(angle) * weight
        cosine = np.cos(angle) * weight
        for channel, amplitude in enumerate((dx, dy)):
            even[channel] += sine * amplitude
            odd[channel] -= cosine * amplitude
        # A crest catches the window light a quarter cycle before displacement peaks.
        even[2] += cosine * glint
        odd[2] += sine * glint

    # Long, angled swells carry the reflected panes sideways. Their path bends
    # in the foreground where there is room to see the valleys between them.
    drift = 13.6*perspective + .012*u + .85*np.sin(.016*u + depth*1.8)
    mode(1, drift, (.4 + 3.15*depth) * (.72 + .65*east), .18 + 1.05*depth,
         (.003 + .010*depth) * (.75 + east))

    # Shorter cross-ripples turn against the main current in the lit window bay.
    cross = 28*perspective - .036*u + .8*np.sin(.018*u - 4.1*depth)
    mode(2, cross, -(.46 + 1.3*depth) * (.6 + pane), .18 + .84*depth,
         .0035 + .010*pane + .004*depth)
    shimmer = 43*perspective + .039*u + .65*np.cos(.023*u + 2.3*depth)
    mode(3, shimmer, (.20 + .55*depth) * (.4 + pane), .08 + .26*depth,
         (.003 + .007*east) * (.6 + pane))

    # The oar disturbs one small patch of water. Elliptical wavefronts flatten
    # toward the viewer, with a quiet center underneath the wooden blade.
    rx = (u-844 - .34*(v-399)) / 52
    ry = (v-399) / 13.2
    radius = np.sqrt(rx*rx + ry*ry)
    wake = np.exp(-radius*radius*.74) * np.minimum(radius*2.4, 1)
    normal_x = rx / np.maximum(radius, .18)
    normal_y = ry / np.maximum(radius, .18)
    mode(2, 10.1*radius, 2.25*wake*normal_x, 1.25*wake*normal_y, .018*wake)

    shape = (3, *x.shape)
    scratch = np.empty((3, *weight.shape), np.float32)

    def sample(phase):
        output = np.zeros(shape, dtype=np.float32)
        target = output[:, band]
        for cycles, (even, odd) in modes.items():
            angle = cycles * math.remainder(phase, math.tau)
            np.multiply(even, math.cos(angle)-1, out=scratch)
            target += scratch
            np.multiply(odd, math.sin(angle), out=scratch)
            target += scratch
        return tuple(output)

    return sample
