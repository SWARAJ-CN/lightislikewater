"""Bake ground-contact leg solves and coordinated upper-body motion into the GLBs."""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation
from .shoes import Last
from .surfaces import between


def unit(v):
    return v / max(np.linalg.norm(v), 1.e-8)


def segment_frame(direction, lateral):
    up = -unit(direction)
    forward = unit(np.cross(lateral, up))
    return Rotation.from_matrix(np.column_stack((np.cross(up, forward), up, forward)))


class Leg:
    def __init__(self, rig, side, sign, vertices, triangles):
        self.hip, self.knee, self.ankle, self.toe = [
            rig.points[rig.names.index(side + joint)] for joint in ('Thigh', 'Shin', 'Foot', 'Toe')]
        self.upper = self.knee - self.hip
        self.lower = self.ankle - self.knee
        self.a, self.b = np.linalg.norm(self.upper), np.linalg.norm(self.lower)
        self.upper_rest = segment_frame(self.upper, [1, 0, 0])
        self.lower_rest = segment_frame(self.lower, [1, 0, 0])
        shoe = Last(rig.body.name, self.ankle, self.toe, sign, vertices, triangles)
        outline, floor, _ = shoe.sole(shoe.angle)
        outline[:, 1] = floor
        self.sole = outline - self.ankle
        self.toe_blend = between((self.sole @ shoe.front - shoe.rear) / shoe.length, .51, .86)[:, None]

    def contact_height(self, foot, toe):
        # Sample the same tread and toe weighting used to build the leather shoe.
        # Rolling from heel to ball must lift the ankle even in double support.
        pivot = self.toe - self.ankle
        sole = self.sole + self.toe_blend * (toe.apply(self.sole - pivot) + pivot - self.sole)
        return .0015 - min(foot.apply(sole)[:, 1])

    def solve(self, hip, target, pelvis, foot, toe):
        reach = target - hip
        axis = unit(reach)
        distance = np.clip(np.linalg.norm(reach), abs(self.a - self.b) + .0001, self.a + self.b - .0001)
        # Project the knee pole onto the plane through the ankle. This also
        # compensates for pelvic yaw, drop and the actor's asymmetric bind pose.
        lateral = unit(np.cross([0, 0, 1], axis))
        pole = unit(np.cross(axis, lateral))
        along = (self.a**2 - self.b**2 + distance**2) / (2 * distance)
        bent = np.sqrt(max(0., self.a**2 - along**2))
        knee = hip + along * axis + bent * pole
        upper = segment_frame(knee - hip, lateral) * self.upper_rest.inv()
        lower = segment_frame(hip + distance * axis - knee, lateral) * self.lower_rest.inv()
        return [pelvis.inv() * upper, upper.inv() * lower, lower.inv() * foot, toe]


# Fraction of a jump through anticipation, toe release, apex and impact.
# The runtime places launch at .18 and first floor contact at .78. Vertical
# world travel comes from gravity; these values only articulate the actor.
JUMP_TIME = [0, .10, .18, .31, .48, .65, .78, .85, .94, 1]
JUMP = PchipInterpolator(JUMP_TIME, np.array([
    [0, -.073, .033, -.003, -.017, -.018, -.034, -.091, -.043, 0],  # pelvis relative to standing height
    [.02, .23, .056, .064, .13, .10, .12, .29, .14, .02],           # chest pitch
    [.035, .60, -.77, -1.10, -.94, -.63, -.43, -.57, -.20, .035],  # shoulder sweep
    [-.22, -.48, -.76, -.96, -.78, -.56, -.42, -.64, -.40, -.22],  # elbow flexion
    [0, 0, 0, .052, .100, .047, 0, 0, 0, 0],                        # air tuck
    [0, 0, 0, .032, .049, .019, .005, .002, 0, 0],                  # split in flight
    [0, .01, .48, .48, .29, .11, .055, .025, .005, 0],              # ankle pitch
]).T, axis=0)

WALK_RISE = PchipInterpolator([0, .16, .40, .62, .83, 1], [-.058, -.061, -.026, -.024, -.043, -.058])
RUN_RISE = PchipInterpolator([0, .20, .42, .66, .82, 1], [-.055, -.093, -.076, -.032, -.014, -.055])


def gait_foot(phase, running):
    stance, stride = (.40, 1.22) if running else (.60, .73)
    plant_pitch = -.045 if running else -.20
    push_pitch = .76 if running else .60
    travel = stance * stride
    if phase < stance:
        p = phase / stance
        rear_roll = between(p, .43 if running else .60, 1)
        pitch = plant_pitch * (1 - between(p, 0, .27)) + push_pitch * rear_roll
        return travel * (.5 - p), 0, pitch, -.49 * rear_roll
    p = (phase - stance) / (1 - stance)
    # Cubic Hermite advance: the heel is still moving back just after release
    # and retracts at ground speed just before contact.
    z = travel * (-.5 + between(p, 0, 1)) - stride * (1 - stance) * p * (1 - p) * (1 - 2*p)
    arc = np.sin(np.pi * p)**1.45
    lift = (.153 if running else .048) * arc * (1.22 - .44*p)
    pitch = push_pitch * (1 - between(p, .06, .60)) + plant_pitch * between(p, .48, .87)
    toe = -.49 * (1 - between(p, 0, .29))
    return z, lift, pitch, toe


class BodyMotion:
    def __init__(self, rig, vertices, triangles):
        self.rig = rig
        self.height = rig.body.a.height
        self.legs = {side: Leg(rig, side, sign, vertices, triangles)
                     for side, sign in [('Left', 1), ('Right', -1)]}

    def sample(self, clip, t):
        rig = self.rig
        h = self.height
        jump, run = clip == 'Jump', clip == 'Run'
        phi = t * 2 * np.pi
        s, c = np.sin(phi), np.cos(phi)
        young = h < 1.5
        rots = {}
        if jump:
            drop, lean, sweep, flex, tuck, split, pitch = JUMP(t)
            offset = h * np.array([0., drop, -.015 * between(-drop, .02, .085)])
            pelvis = Rotation.identity()
            rots['Spine'] = [lean*.40, 0, 0]
            rots['Chest'] = [lean*.60, split*.48, 0]
            rots['Neck'] = [-lean*.25, -split*.19, 0]
            rots['Head'] = [-lean*.49, -split*.27, 0]
        else:
            drop = (RUN_RISE if run else WALK_RISE)((t*2) % 1)
            offset = h * np.array([(.012 if run else .020)*s, drop, 0])
            yaw = -(.11 if run else .075) * c
            roll = -(.052 if run else .038) * np.sin(phi+.16)
            pelvis = Rotation.from_euler('xyz', [(.054 if run else .022), yaw, roll])
            lean = (.165 if run else .036) + (.028 if run else .013) * np.sin(phi*2-.60)
            rots['Spine'] = [lean*.48, -yaw*.88, -roll*.62]
            rots['Chest'] = [lean*.52, -yaw*1.05, -roll*.72]
            rots['Neck'] = [-lean*.35, yaw*.38, roll*.15]
            rots['Head'] = [-lean*.61, yaw*.52, roll*.13]

        quat = np.tile([0., 0., 0., 1.], (len(rig.names), 1))
        quat[rig.names.index('Hips')] = pelvis.as_quat()
        targets = []
        for side, sign in [('Left', 1), ('Right', -1)]:
            leg = self.legs[side]
            if jump:
                z = sign * split
                lift = tuck * (1.10 if sign == 1 else .76)
                foot_pitch = pitch + (-.10 if sign == 1 else .15) * tuck/.10
                toe_pitch = -.48 * between(foot_pitch, .05, .55)
                upper = sweep + sign * .65 * split
                elbow = flex + sign * split
                spreading = .12 * between(t, .16, .35) * (1 - between(t, .78, .95))
                upper_roll = -sign * (.28 - spreading)
                upper_yaw = sign * .09 * np.sin(np.pi*t)
                wrist = [.018 + .16*np.sin(2*np.pi*t-.18), sign*(.05 + .15*np.sin(np.pi*t)), sign*.035]
            else:
                leg_phase = (t + (0 if sign == 1 else .5)) % 1
                z, lift, foot_pitch, toe_pitch = gait_foot(leg_phase, run)
                pulse = 2*np.pi*leg_phase
                pump = np.cos(pulse+.10)
                drive = (1-pump)*.5
                # Elbow drives back first. The wrist lags direction changes;
                # the elbow closes on the forward swing and opens behind.
                amplitude = (.84 if run else .37) * (1.04 if young else .95)
                upper = (.06 if run else .04) + amplitude*(pump+.09*np.sin(2*pulse-.35))
                elbow = (-.94 if run else -.24) - (.66 if run else .30)*(.5-.5*np.cos(pulse-.24))
                upper_yaw = -sign*((.03 if run else .01)+(.43 if run else .15)*drive)
                upper_roll = -sign * ((.27 if run else .29)+.045*(1-drive))
                wrist = [.03 + (.16 if run else .07)*np.sin(pulse-.42),
                         sign*(.04+(.27 if run else .12)*np.sin(pulse-.25)),
                         -sign*(.025+(.09 if run else .035)*np.cos(pulse-.56))]
            rots[side+'Clavicle'] = [upper*.075, -sign*upper*.12, sign*(.023 + .028*max(0,-upper))]
            rots[side+'UpperArm'] = [upper, upper_yaw, upper_roll]
            rots[side+'Forearm'] = [elbow, -sign*.055, -sign*.015]
            rots[side+'Hand'] = wrist

            foot = Rotation.from_euler('xyz', [foot_pitch, sign*.035, 0.])
            toe = Rotation.from_rotvec([toe_pitch, 0., 0.])
            ankle_target = leg.ankle.copy()
            ankle_target[0] -= sign*h*.013
            ankle_target[1] = leg.contact_height(foot, toe) + h*lift
            ankle_target[2] += h*z
            hip_root = rig.points[0] + pelvis.apply(leg.hip - rig.points[0])
            horizontal = (ankle_target - hip_root - offset)[[0, 2]]
            max_drop = np.sqrt(max(0., (leg.a + leg.b - .00015)**2 - horizontal @ horizontal))
            # A child's shorter shins and a parent's longer shoe produce different
            # limits at the same normalized stride. Lower the pelvis as necessary
            # to keep both soles reachable through the entire contact interval.
            offset[1] = min(offset[1], ankle_target[1] + max_drop - hip_root[1])
            targets.append((side, leg, hip_root, ankle_target, foot, toe))
        for side, leg, hip_root, ankle_target, foot, toe in targets:
            hip = hip_root + offset
            for part, rotation in zip(('Thigh','Shin','Foot','Toe'), leg.solve(hip, ankle_target, pelvis, foot, toe)):
                quat[rig.names.index(side+part)] = rotation.as_quat()
        for joint, angles in rots.items():
            quat[rig.names.index(joint)] = Rotation.from_euler('xyz', angles).as_quat()
        return quat, offset
