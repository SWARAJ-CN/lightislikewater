"""Cover motion in the original 1672 × 941 image's pixel coordinates.

prepare_subjects(x, y) accepts a grid of source coordinates and returns a
sampler for phases expressed in radians. Its offsets are inverse (destination
to source), in original image pixels, and already weighted by the returned
mask. Sample the cover once after combining the water and subject offsets.
"""
from math import cos, radians, sin

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, map_coordinates


# Contours follow the painted waterline, the gunwales, the exposed blade and
# each passenger. Separate scarf ends retain the visible gaps above the stern.
HULL = [
    (982,520),(990,518),(999,519),(1007,516),(1025,513),(1025,505),
    (1029,501),(1042,500),(1042,498),(1057,498),(1059,502),(1066,500),
    (1069,506),(1090,508),(1122,512),(1188,522),(1247,520),(1306,520),
    (1364,504),(1388,487),(1404,478),(1420,476),(1423,473),(1427,474),
    (1454,471),(1455,469),(1460,469),(1462,471),(1506,468),(1510,460),
    (1519,460),(1522,463),(1529,461),(1531,463),(1531,469),(1527,472),
    (1537,473),(1544,479),(1544,484),(1541,490),(1537,498),(1532,515),
    (1526,538),(1520,553),(1511,565),(1499,574),(1483,580),(1452,585),
    (1418,592),(1371,597),(1325,602),(1276,608),(1209,613),(1158,617),
    (1096,621),(1051,623),(1008,623),(1004,612),(998,594),(993,575),
    (988,555),(985,538)
]
OAR = [
    (1294,518),(1298,513),(1305,514),(1318,527),(1332,546),(1352,568),
    (1372,590),(1378,597),(1387,602),(1400,608),(1410,616),(1424,632),
    (1439,649),(1451,663),(1461,673),(1460,678),(1453,680),(1439,677),
    (1423,673),(1409,667),(1397,660),(1387,651),(1379,643),(1372,633),
    (1367,621),(1362,609),(1357,596),(1343,573),(1325,552),(1307,532)
]
OLDER_HAIR = [
    (1148,356),(1143,354),(1146,350),(1140,351),(1138,345),(1143,343),
    (1137,339),(1136,333),(1141,335),(1139,328),(1144,329),(1144,322),
    (1149,317),(1154,312),(1158,308),(1165,306),(1170,308),(1174,303),
    (1183,300),(1191,302),(1198,305),(1203,303),(1210,307),(1214,312),
    (1220,312),(1221,317),(1217,319),(1224,322),(1227,327),(1223,330),
    (1230,333),(1228,338),(1223,341),(1226,344),(1223,348),(1219,348),
    (1218,353),(1211,355),(1204,363),(1200,369),(1192,367),(1178,369),
    (1158,373),(1153,369),(1150,366),(1147,364)
]
YOUNGER_HAIR = [
    (1287,409),(1281,406),(1283,402),(1277,398),(1279,395),(1284,396),
    (1278,388),(1282,390),(1284,381),(1289,375),(1294,369),(1298,367),
    (1304,365),(1305,363),(1311,363),(1317,360),(1324,360),(1332,363),
    (1338,364),(1346,369),(1349,373),(1352,375),(1351,380),(1356,385),
    (1354,389),(1358,391),(1355,395),(1356,399),(1352,402),(1349,407),
    (1344,413),(1339,417),(1329,420),(1316,421),(1301,423),(1292,420)
]
OLDER = [
    (1151,356),(1202,338),(1214,347),(1214,354),(1210,362),(1209,376),
    (1215,385),(1220,391),(1230,395),(1237,401),(1241,411),(1243,422),
    (1248,427),(1245,432),(1251,437),(1254,445),(1261,450),(1267,456),
    (1272,458),(1274,465),(1272,470),(1279,477),(1288,485),(1300,495),
    (1312,502),(1317,504),(1318,510),(1322,514),(1322,520),(1318,524),
    (1312,525),(1302,522),(1295,528),(1286,525),(1280,519),(1276,515),
    (1263,525),(1228,529),(1184,530),(1141,526),(1108,521),(1097,508),
    (1102,465),(1099,434),(1107,411),(1115,397),(1125,392),(1129,384),
    (1137,383),(1138,377),(1152,374),(1158,369)
]
YOUNGER = [
    (1286,399),(1346,395),(1348,404),(1346,414),(1341,418),(1347,421),
    (1356,426),(1364,433),(1372,438),(1380,444),(1377,448),(1382,453),
    (1388,460),(1391,468),(1397,471),(1400,477),(1406,480),(1409,486),
    (1411,499),(1410,514),(1406,521),(1376,525),(1323,528),(1281,524),
    (1267,503),(1261,477),(1260,466),(1269,465),(1274,473),(1276,461),
    (1280,455),(1282,446),(1289,438),(1301,430),(1304,425),(1296,424),
    (1294,419),(1289,416)
]
SCARF_TAIL = [
    (1168,390),(1154,399),(1140,410),(1125,422),(1107,439),(1093,450),
    (1080,458),(1069,467),(1059,472),(1046,474),(1039,477),(1030,479),
    (1032,469),(1022,463),(1016,456),(1007,454),(1001,455),(994,462),
    (983,468),(975,472),(982,458),(968,459),(979,449),(985,442),(993,438),
    (1001,430),(1011,425),(1019,425),(1026,422),(1043,419),(1059,419),
    (1076,422),(1090,418),(1105,416),(1118,409),(1137,402)
]
SCARF_NEAR = [
    (1160,399),(1151,419),(1144,437),(1138,454),(1131,476),(1123,493),
    (1118,509),(1109,516),(1098,514),(1091,509),(1086,505),(1081,500),
    (1072,498),(1082,479),(1090,465),(1096,452),(1108,438),(1124,419)
]
TASSELS = [
    [(1002,447),(988,457),(972,481)],[(1009,451),(986,466),(979,487)],
    [(1012,453),(995,471),(987,490)],[(1007,453),(994,476),(992,496)],
    [(997,448),(981,455),(969,467)],[(1051,466),(1040,475),(1034,485)],
    [(1058,467),(1046,478),(1041,488)],[(1064,465),(1052,477),(1048,491)],
    [(1095,490),(1080,497),(1072,508)],[(1095,494),(1086,507),(1081,515)],
    [(1099,496),(1091,514),(1087,523)],[(1103,496),(1099,515),(1094,523)],
    [(1109,497),(1102,518),(1100,524)],[(1115,496),(1112,511),(1107,525)],
    [(1119,494),(1115,514),(1114,524)]
]
ropes = [[(987,553),(985,582),(981,611),(979,636)],
         [(1536,493),(1538,509),(1542,535),(1544,553)]]
BOUNDS = (936, 269, 1576, 711)


def _silhouette(polygons, lines, bounds, margin, feather):
    """Hold the boundary pixels through their full excursion, then ease out."""
    left, top, right, bottom = bounds
    matte = Image.new('L', (right-left, bottom-top))
    draw = ImageDraw.Draw(matte)

    def points(path):
        return [(x-left, y-top) for x, y in path]

    for path in polygons:
        draw.polygon(points(path), fill=255)
    for path in lines:
        draw.line(points(path), fill=255, width=2)
    distance = distance_transform_edt(np.asarray(matte) == 0)
    edge = np.clip((distance-margin) / feather, 0, 1)
    return (1-edge*edge*(3-2*edge)).astype(np.float32)


def _wind_patch(name, contours, lines, bounds):
    """A painted wind field. Pin the eyelids, ears, napes and scarf knot."""
    left, top, right, bottom = bounds
    y, x = np.mgrid[top:bottom,left:right].astype(np.float32)
    mask = _silhouette(contours, lines, bounds, 4, 8)
    if name == 'scarf':
        free = np.clip((1151-x)/126, 0, 1)
        fold = (1151-x)*.035 + (y-445)*.042
        # The long end ripples vertically and the hanging one bends sideways.
        hanging = np.clip((x-1057)/44, 0, 1)*np.clip((y-449)/50, 0, 1)
        horizontal = (1.1+4*hanging)*free
        vertical = (5.3-1.4*hanging)*free
    else:
        if name == 'older':
            root = np.interp(x,[1135,1150,1162,1180,1197,1212,1220,1231],
                              [353,366,373,372,365,349,343,339])
            angle = (x-1181)*.042+(y-333)*.022
            height = 38
        else:
            root = np.interp(x,[1276,1287,1297,1317,1334,1349,1359],
                              [398,406,413,423,416,403,396])
            angle = (x-1319)*.052-(y-386)*.03+.98
            height = 34
        free = np.clip((root-y)/height, 0, 1)
        free = free*free*(3-2*free)
        # Distinct painted curls bend in the same draft at slightly different
        # phases. Their displacement vanishes at the skin and increases at tips.
        fold = angle+.4*np.sin(x*.133+y*.053)
        horizontal = (2.6+.55*np.cos(x*.125+y*.084))*free
        vertical = (1.55+.35*np.sin(x*.12-y*.09))*free
    # Two temporal quadratures make a travelling ripple. Both coefficients
    # vanish at the loop seam, so the first frame aligns with the original.
    return [np.asarray(field*mask,dtype=np.float32) for field in (
        horizontal*np.cos(fold),horizontal*.70*np.sin(fold),
        vertical*np.sin(fold+.5),vertical*.74*np.cos(fold+.5)
    )]


def _window(x,y,bounds):
    left, top, right, bottom = bounds
    inside = (x>=left)&(x<right)&(y>=top)&(y<bottom)
    rows=np.flatnonzero(inside.any(axis=1))
    cols=np.flatnonzero(inside.any(axis=0))
    if rows.size and cols.size:
        return (slice(rows[0],rows[-1]+1),slice(cols[0],cols[-1]+1))
    return None


def prepare_subjects(x, y):
    """Precompute the contours and return sample(phase) -> (dx, dy, mask)."""
    x,y = np.broadcast_arrays(np.asarray(x,dtype=np.float32),np.asarray(y,dtype=np.float32))
    region = _window(x,y,BOUNDS)
    mask = np.zeros(x.shape,dtype=np.float32)
    if region is None:
        return lambda phase: (np.zeros_like(mask),np.zeros_like(mask),mask)
    local_x,local_y=x[region],y[region]
    matte=_silhouette([HULL,OAR,OLDER,YOUNGER,OLDER_HAIR,YOUNGER_HAIR,SCARF_TAIL,SCARF_NEAR],
                      TASSELS+ropes,BOUNDS,10,17)
    mask[region]=map_coordinates(matte,(local_y-BOUNDS[1],local_x-BOUNDS[0]),order=1,prefilter=False)
    mask.setflags(write=False)
    weight=mask[region]
    # Pivot at the loaded hull's centre of buoyancy, not in the boys' heads.
    rx,ry=local_x-1262,local_y-572
    patches=[]
    for name,paths,lines,bounds in [
        ('older',[OLDER_HAIR],[],(1112,278,1251,394)),
        ('younger',[YOUNGER_HAIR],[],(1256,339,1378,445)),
        ('scarf',[SCARF_TAIL,SCARF_NEAR],TASSELS,(945,372,1181,549))
    ]:
        area=_window(local_x,local_y,bounds)
        if area is not None:
            fields=_wind_patch(name,paths,lines,bounds)
            patches.append((name,area,local_x[area]-bounds[0],local_y[area]-bounds[1],fields))

    def sample(phase):
        a=float(phase)
        sw,cs=sin(a),cos(a)
        tx=1.45*sw+.55*sin(2*a)
        ty=4.9*sw+.62*sin(2*a)-.68*(1-cs)
        theta=radians(.76*sw-.15*sin(2*a)+.13*(1-cs))
        c,s=cos(theta),sin(theta)
        # Inverse rigid transform, including the oar shaft, hand and blade.
        u=(c-1)*rx+s*ry-c*tx-s*ty
        v=-s*rx+(c-1)*ry+s*tx-c*ty
        for name,area,px,py,fields in patches:
            gust = 2*a
            wave = sin(gust)+.22*sin(3*a if name!='scarf' else a)
            lag = 1-cos(gust)
            field_x=fields[0]*wave+fields[1]*lag
            field_y=fields[2]*wave+fields[3]*lag
            # Evaluate in the body's moving coordinates. The hair roots and
            # scarf knot stay attached even at the extremes of the boat's roll.
            coords=(py+v[area],px+u[area])
            u[area]+=map_coordinates(field_x,coords,order=1,prefilter=False)
            v[area]+=map_coordinates(field_y,coords,order=1,prefilter=False)
        dx=np.zeros_like(mask)
        dy=np.zeros_like(mask)
        dx[region]=u*weight
        dy[region]=v*weight
        return dx,dy,mask

    return sample
