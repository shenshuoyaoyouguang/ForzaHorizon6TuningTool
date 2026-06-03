import { clampFH6Value, classFromPi, sanitizeVehicleForFH6 } from './fh6Compatibility';
import type {
  DrivetrainUpgradeParts,
  EngineUpgradeParts,
  InstalledUpgradeParts,
  UpgradeAero,
  UpgradeAntiRollBars,
  UpgradeBrakes,
  UpgradeDifferential,
  UpgradeDifferentialPartLevel,
  UpgradeDrivetrain,
  UpgradePartLevel,
  UpgradePower,
  UpgradeRestrictorPlate,
  UpgradeSelections,
  UpgradeSuspension,
  UpgradeTireWidth,
  UpgradeTransmission,
  UpgradeTransmissionPartLevel,
  UpgradeWeightReduction,
  VehicleInput,
} from './types';

export type UpgradeRecommendationChange = {
  key: keyof UpgradeSelections;
  from: UpgradeSelections[keyof UpgradeSelections];
  to: UpgradeSelections[keyof UpgradeSelections];
};

export type UpgradeRecommendation = {
  targetPi: number;
  buildPi: number;
  gap: number;
  isAboveTarget: boolean;
  upgrades: UpgradeSelections;
  changes: UpgradeRecommendationChange[];
};

export const defaultUpgradeSelections: UpgradeSelections = {
  power: 'stock',
  weightReduction: 'stock',
  tireCompound: 'stock',
  tireWidth: 'stock',
  drivetrain: 'stock',
  aero: 'stock',
  transmission: 'stock',
  suspension: 'stock',
  antiRollBars: 'stock',
  brakes: 'stock',
  differential: 'stock',
};

export const defaultEngineUpgradeParts: EngineUpgradeParts = {
  intake: 'stock',
  fuelSystem: 'stock',
  ignition: 'stock',
  exhaust: 'stock',
  camshaft: 'stock',
  valves: 'stock',
  displacement: 'stock',
  pistons: 'stock',
  aspiration: 'stock',
  intercooler: 'stock',
  oilCooling: 'stock',
  flywheel: 'stock',
  restrictorPlate: 'none',
};

export const defaultDrivetrainUpgradeParts: DrivetrainUpgradeParts = {
  clutch: 'stock',
  transmission: 'stock',
  driveline: 'stock',
  differential: 'stock',
};

export const defaultInstalledUpgradeParts: InstalledUpgradeParts = {
  engine: defaultEngineUpgradeParts,
  drivetrain: defaultDrivetrainUpgradeParts,
};

const partLevelRank: Record<UpgradePartLevel, number> = {
  stock: 0,
  street: 1,
  sport: 2,
  race: 3,
};

const transmissionPartRank: Record<UpgradeTransmissionPartLevel, number> = {
  stock: 0,
  sport: 2,
  race: 3,
  drift4: 3,
};

const differentialPartRank: Record<UpgradeDifferentialPartLevel, number> = {
  stock: 0,
  sport: 2,
  race: 3,
  drift: 3,
};

const restrictorPlateRank: Record<UpgradeRestrictorPlate, number> = {
  none: 0,
  stock: 1,
  noRestrictor: 2,
  remove: 3,
};

const partLevels = ['stock', 'street', 'sport', 'race'] as const;
const transmissionPartLevels = ['stock', 'sport', 'race', 'drift4'] as const;
const differentialPartLevels = ['stock', 'sport', 'race', 'drift'] as const;
const restrictorPlateLevels = ['none', 'stock', 'noRestrictor', 'remove'] as const;
const enginePartKeys = Object.keys(defaultEngineUpgradeParts) as Array<keyof EngineUpgradeParts>;

const enginePowerWeights: Record<keyof EngineUpgradeParts, number> = {
  intake: 0.03,
  fuelSystem: 0.035,
  ignition: 0.025,
  exhaust: 0.04,
  camshaft: 0.055,
  valves: 0.035,
  displacement: 0.07,
  pistons: 0.04,
  aspiration: 0.07,
  intercooler: 0.025,
  oilCooling: 0.015,
  flywheel: 0.02,
  restrictorPlate: 0.05,
};

const engineTorqueWeights: Record<keyof EngineUpgradeParts, number> = {
  intake: 0.024,
  fuelSystem: 0.032,
  ignition: 0.02,
  exhaust: 0.036,
  camshaft: 0.04,
  valves: 0.03,
  displacement: 0.068,
  pistons: 0.034,
  aspiration: 0.058,
  intercooler: 0.024,
  oilCooling: 0.014,
  flywheel: 0.006,
  restrictorPlate: 0.045,
};

const enginePiWeights: Record<keyof EngineUpgradeParts, number> = {
  intake: 12,
  fuelSystem: 14,
  ignition: 9,
  exhaust: 16,
  camshaft: 22,
  valves: 14,
  displacement: 28,
  pistons: 16,
  aspiration: 26,
  intercooler: 8,
  oilCooling: 6,
  flywheel: 8,
  restrictorPlate: 18,
};

function validPartLevel(value: unknown): UpgradePartLevel {
  return partLevels.includes(value as UpgradePartLevel) ? (value as UpgradePartLevel) : 'stock';
}

function validTransmissionPartLevel(value: unknown): UpgradeTransmissionPartLevel {
  return transmissionPartLevels.includes(value as UpgradeTransmissionPartLevel)
    ? (value as UpgradeTransmissionPartLevel)
    : 'stock';
}

function validDifferentialPartLevel(value: unknown): UpgradeDifferentialPartLevel {
  return differentialPartLevels.includes(value as UpgradeDifferentialPartLevel)
    ? (value as UpgradeDifferentialPartLevel)
    : 'stock';
}

function validRestrictorPlate(value: unknown): UpgradeRestrictorPlate {
  return restrictorPlateLevels.includes(value as UpgradeRestrictorPlate)
    ? (value as UpgradeRestrictorPlate)
    : 'none';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeEngineUpgradeParts(parts?: Partial<EngineUpgradeParts>): EngineUpgradeParts {
  const record = asRecord(parts);

  return {
    intake: validPartLevel(record.intake),
    fuelSystem: validPartLevel(record.fuelSystem),
    ignition: validPartLevel(record.ignition),
    exhaust: validPartLevel(record.exhaust),
    camshaft: validPartLevel(record.camshaft),
    valves: validPartLevel(record.valves),
    displacement: validPartLevel(record.displacement),
    pistons: validPartLevel(record.pistons),
    aspiration: validPartLevel(record.aspiration),
    intercooler: validPartLevel(record.intercooler),
    oilCooling: validPartLevel(record.oilCooling),
    flywheel: validPartLevel(record.flywheel),
    restrictorPlate: validRestrictorPlate(record.restrictorPlate),
  };
}

function normalizeDrivetrainUpgradeParts(
  parts?: Partial<DrivetrainUpgradeParts>
): DrivetrainUpgradeParts {
  const record = asRecord(parts);

  return {
    clutch: validPartLevel(record.clutch),
    transmission: validTransmissionPartLevel(record.transmission),
    driveline: validPartLevel(record.driveline),
    differential: validDifferentialPartLevel(record.differential),
  };
}

export function normalizeInstalledUpgradeParts(
  parts?: Partial<InstalledUpgradeParts>
): InstalledUpgradeParts {
  return {
    engine: normalizeEngineUpgradeParts(parts?.engine),
    drivetrain: normalizeDrivetrainUpgradeParts(parts?.drivetrain),
  };
}

function partRank(value: UpgradePartLevel) {
  return partLevelRank[value];
}

function enginePartRank(parts: EngineUpgradeParts, key: keyof EngineUpgradeParts) {
  return key === 'restrictorPlate'
    ? restrictorPlateRank[parts.restrictorPlate]
    : partRank(parts[key]);
}

function effectivePartLevel(current: UpgradePartLevel, base: UpgradePartLevel): UpgradePartLevel {
  return partRank(current) >= partRank(base) ? current : base;
}

function effectiveRestrictorPlate(
  current: UpgradeRestrictorPlate,
  base: UpgradeRestrictorPlate
): UpgradeRestrictorPlate {
  return restrictorPlateRank[current] >= restrictorPlateRank[base] ? current : base;
}

function effectiveTransmissionPartLevel(
  current: UpgradeTransmissionPartLevel,
  base: UpgradeTransmissionPartLevel
): UpgradeTransmissionPartLevel {
  return transmissionPartRank[current] >= transmissionPartRank[base] ? current : base;
}

function effectiveDifferentialPartLevel(
  current: UpgradeDifferentialPartLevel,
  base: UpgradeDifferentialPartLevel
): UpgradeDifferentialPartLevel {
  return differentialPartRank[current] >= differentialPartRank[base] ? current : base;
}

export function ensureInstalledPartsRespectBase(
  parts: InstalledUpgradeParts,
  baseParts: InstalledUpgradeParts
): InstalledUpgradeParts {
  const engine = { ...parts.engine };
  enginePartKeys.forEach((key) => {
    if (key === 'restrictorPlate') {
      engine.restrictorPlate = effectiveRestrictorPlate(
        parts.engine.restrictorPlate,
        baseParts.engine.restrictorPlate
      );
      return;
    }

    engine[key] = effectivePartLevel(parts.engine[key], baseParts.engine[key]);
  });

  return {
    engine,
    drivetrain: {
      clutch: effectivePartLevel(parts.drivetrain.clutch, baseParts.drivetrain.clutch),
      transmission: effectiveTransmissionPartLevel(
        parts.drivetrain.transmission,
        baseParts.drivetrain.transmission
      ),
      driveline: effectivePartLevel(parts.drivetrain.driveline, baseParts.drivetrain.driveline),
      differential: effectiveDifferentialPartLevel(
        parts.drivetrain.differential,
        baseParts.drivetrain.differential
      ),
    },
  };
}

function engineLevelContribution(
  parts: EngineUpgradeParts,
  weights: Record<keyof EngineUpgradeParts, number>
) {
  return enginePartKeys.reduce(
    (total, key) => total + weights[key] * (enginePartRank(parts, key) / 3),
    0
  );
}

function enginePiContribution(parts: EngineUpgradeParts) {
  return enginePartKeys.reduce(
    (total, key) => total + enginePiWeights[key] * (enginePartRank(parts, key) / 3),
    0
  );
}

function hasEnginePartDelta(baseParts: EngineUpgradeParts, installedParts: EngineUpgradeParts) {
  return enginePartKeys.some(
    (key) => enginePartRank(installedParts, key) > enginePartRank(baseParts, key)
  );
}

function transmissionPartDelta(
  baseParts: DrivetrainUpgradeParts,
  installedParts: DrivetrainUpgradeParts
) {
  return Math.max(
    0,
    transmissionPartRank[installedParts.transmission] - transmissionPartRank[baseParts.transmission]
  );
}

function differentialPartDelta(
  baseParts: DrivetrainUpgradeParts,
  installedParts: DrivetrainUpgradeParts
) {
  return Math.max(
    0,
    differentialPartRank[installedParts.differential] - differentialPartRank[baseParts.differential]
  );
}

function upgradedTransmissionGearCount(
  baseGearCount: number,
  transmission: UpgradeTransmissionPartLevel
) {
  if (transmission === 'drift4') {
    return 4;
  }

  if (transmission === 'race') {
    return Math.max(baseGearCount, baseGearCount + 1);
  }

  return baseGearCount;
}

export function upgradeSelectionsFromInstalledParts(
  parts: InstalledUpgradeParts
): UpgradeSelections {
  const engineRankAverage =
    enginePartKeys.reduce((total, key) => total + enginePartRank(parts.engine, key), 0) /
    enginePartKeys.length;
  const power: UpgradePower =
    engineRankAverage >= 2.45
      ? 'race'
      : engineRankAverage >= 1.45
        ? 'sport'
        : engineRankAverage >= 0.45
          ? 'street'
          : 'stock';
  const transmission: UpgradeTransmission =
    parts.drivetrain.transmission === 'drift4'
      ? 'drift4'
      : parts.drivetrain.transmission === 'race'
        ? 'race'
        : parts.drivetrain.transmission === 'sport'
          ? 'sport'
          : 'stock';
  const differential: UpgradeDifferential =
    parts.drivetrain.differential === 'drift'
      ? 'drift'
      : parts.drivetrain.differential === 'race'
        ? 'race'
        : 'stock';

  return {
    ...defaultUpgradeSelections,
    power,
    transmission,
    differential,
  };
}

const powerMultipliers: Record<UpgradePower, number> = {
  stock: 1,
  street: 1.12,
  sport: 1.25,
  race: 1.42,
};

const torqueMultipliers: Record<UpgradePower, number> = {
  stock: 1,
  street: 1.1,
  sport: 1.21,
  race: 1.36,
};

const weightMultipliers: Record<UpgradeWeightReduction, number> = {
  stock: 1,
  street: 0.96,
  sport: 0.92,
  race: 0.86,
};

const widthAdds: Record<UpgradeTireWidth, number> = {
  stock: 0,
  street: 10,
  sport: 20,
  race: 30,
};

const transmissionGearAdds: Record<UpgradeTransmission, number> = {
  stock: 0,
  sport: 0,
  race: 1,
  drift4: 0,
};

const suspensionSpringScale: Record<UpgradeSuspension, number> = {
  stock: 1,
  sport: 1.1,
  race: 1.22,
  rally: 0.82,
  drift: 1.05,
};

// FH6 does not expose exact per-part PI deltas, so these are category-level
// estimates tuned to match the way maxed low/mid-class builds can climb into S2.
const piAdds = {
  power: { stock: 0, street: 42, sport: 92, race: 165 } satisfies Record<UpgradePower, number>,
  weightReduction: { stock: 0, street: 18, sport: 38, race: 62 } satisfies Record<
    UpgradeWeightReduction,
    number
  >,
  tireWidth: { stock: 0, street: 10, sport: 21, race: 32 } satisfies Record<
    UpgradeTireWidth,
    number
  >,
  drivetrain: { stock: 0, FWD: 4, RWD: 8, AWD: 34 } satisfies Record<UpgradeDrivetrain, number>,
  aero: { stock: 0, front: 11, rear: 11, race: 22 } satisfies Record<UpgradeAero, number>,
  transmission: { stock: 0, sport: 10, race: 22, drift4: 18 } satisfies Record<
    UpgradeTransmission,
    number
  >,
  suspension: { stock: 0, sport: 12, race: 24, rally: 20, drift: 22 } satisfies Record<
    UpgradeSuspension,
    number
  >,
  antiRollBars: { stock: 0, race: 12 } satisfies Record<UpgradeAntiRollBars, number>,
  brakes: { stock: 0, race: 14 } satisfies Record<UpgradeBrakes, number>,
  differential: { stock: 0, race: 10, drift: 10 } satisfies Record<UpgradeDifferential, number>,
  tireCompound: {
    stock: 0,
    street: 16,
    sport: 34,
    semiSlick: 60,
    slick: 80,
    rally: 34,
    offroad: 24,
    snow: 10,
    drift: 38,
  },
};

export function normalizeUpgradeSelections(
  upgrades?: Partial<UpgradeSelections>
): UpgradeSelections {
  return {
    ...defaultUpgradeSelections,
    ...upgrades,
  };
}

function effectiveByRank<T extends string>(current: T, base: T, ranks: Record<T, number>): T {
  return ranks[current] >= ranks[base] ? current : base;
}

function effectiveOptionalChoice<T extends string>(current: T, base: T, stockValue: T): T {
  return current === stockValue ? base : current;
}

export function ensureUpgradeSelectionsRespectBase(
  upgrades?: Partial<UpgradeSelections>,
  baseUpgrades?: Partial<UpgradeSelections>
): UpgradeSelections {
  const current = normalizeUpgradeSelections(upgrades);
  const base = normalizeUpgradeSelections(baseUpgrades);

  return {
    power: effectiveByRank(current.power, base.power, partLevelRank),
    weightReduction: effectiveByRank(current.weightReduction, base.weightReduction, partLevelRank),
    tireCompound: effectiveOptionalChoice(current.tireCompound, base.tireCompound, 'stock'),
    tireWidth: effectiveByRank(current.tireWidth, base.tireWidth, partLevelRank),
    drivetrain: effectiveOptionalChoice(current.drivetrain, base.drivetrain, 'stock'),
    aero: effectiveOptionalChoice(current.aero, base.aero, 'stock'),
    transmission: effectiveByRank(current.transmission, base.transmission, transmissionPartRank),
    suspension: effectiveOptionalChoice(current.suspension, base.suspension, 'stock'),
    antiRollBars: effectiveOptionalChoice(current.antiRollBars, base.antiRollBars, 'stock'),
    brakes: effectiveOptionalChoice(current.brakes, base.brakes, 'stock'),
    differential: effectiveByRank(current.differential, base.differential, {
      stock: 0,
      race: 3,
      drift: 3,
    }),
  };
}

const advisorChoiceSets: { [Key in keyof UpgradeSelections]: Array<UpgradeSelections[Key]> } = {
  power: ['stock', 'street', 'sport', 'race'],
  weightReduction: ['stock', 'street', 'sport', 'race'],
  tireCompound: [
    'stock',
    'street',
    'sport',
    'semiSlick',
    'slick',
    'rally',
    'offroad',
    'snow',
    'drift',
  ],
  tireWidth: ['stock', 'street', 'sport', 'race'],
  drivetrain: ['stock', 'FWD', 'RWD', 'AWD'],
  aero: ['stock', 'front', 'rear', 'race'],
  transmission: ['stock', 'sport', 'race', 'drift4'],
  suspension: ['stock', 'sport', 'race', 'rally', 'drift'],
  antiRollBars: ['stock', 'race'],
  brakes: ['stock', 'race'],
  differential: ['stock', 'race', 'drift'],
};

const advisorKeys: Array<keyof UpgradeSelections> = [
  'weightReduction',
  'tireCompound',
  'tireWidth',
  'drivetrain',
  'aero',
  'transmission',
  'suspension',
  'antiRollBars',
  'brakes',
];

function advisorChoiceSetsForTarget(targetPi: number): {
  [Key in keyof UpgradeSelections]: Array<UpgradeSelections[Key]>;
} {
  const targetClass = classFromPi(targetPi);

  if (targetClass === 'D' || targetClass === 'C') {
    return {
      ...advisorChoiceSets,
      power: ['stock', 'street'],
      tireCompound: ['stock', 'street', 'sport', 'rally', 'offroad', 'snow', 'drift'],
      drivetrain: ['stock'],
    };
  }

  if (targetClass === 'B') {
    return {
      ...advisorChoiceSets,
      power: ['stock', 'street', 'sport'],
      tireCompound: ['stock', 'street', 'sport', 'semiSlick', 'rally', 'offroad', 'snow', 'drift'],
      drivetrain: ['stock'],
    };
  }

  if (targetClass === 'A') {
    return {
      ...advisorChoiceSets,
      power: ['stock', 'street', 'sport', 'race'],
      tireCompound: [
        'stock',
        'street',
        'sport',
        'semiSlick',
        'slick',
        'rally',
        'offroad',
        'snow',
        'drift',
      ],
      drivetrain: ['stock'],
    };
  }

  return advisorChoiceSets;
}

function upgradeChanges(
  from: UpgradeSelections,
  to: UpgradeSelections
): UpgradeRecommendationChange[] {
  return advisorKeys
    .filter((key) => from[key] !== to[key])
    .map((key) => ({
      key,
      from: from[key],
      to: to[key],
    }));
}

function advisorScore(buildPi: number, targetPi: number, changeCount: number) {
  if (buildPi <= targetPi) {
    return (targetPi - buildPi) * 10 + changeCount * 4;
  }

  return 10000 + (buildPi - targetPi) * 24 + changeCount * 5;
}

export function recommendUpgradeBuild(
  baseVehicle: VehicleInput,
  targetPi: number,
  currentInput?: Partial<UpgradeSelections>
): UpgradeRecommendation {
  const currentUpgrades = normalizeUpgradeSelections(currentInput);
  const safeTarget = clampFH6Value('buildPi', targetPi);
  const currentBuild = applyUpgradeSelections(baseVehicle, currentUpgrades);
  const targetChoiceSets = advisorChoiceSetsForTarget(safeTarget);

  type Candidate = {
    upgrades: UpgradeSelections;
    buildPi: number;
  };

  let beam: Candidate[] = [{ upgrades: currentUpgrades, buildPi: currentBuild.buildPi }];

  for (const key of advisorKeys) {
    const nextCandidates = new Map<string, Candidate>();

    for (const candidate of beam) {
      for (const value of targetChoiceSets[key]) {
        const upgrades = normalizeUpgradeSelections({ ...candidate.upgrades, [key]: value });
        const build = applyUpgradeSelections(baseVehicle, upgrades);
        const signature = JSON.stringify(upgrades);
        const existing = nextCandidates.get(signature);

        if (
          !existing ||
          advisorScore(
            build.buildPi,
            safeTarget,
            upgradeChanges(currentUpgrades, upgrades).length
          ) <
            advisorScore(
              existing.buildPi,
              safeTarget,
              upgradeChanges(currentUpgrades, existing.upgrades).length
            )
        ) {
          nextCandidates.set(signature, { upgrades, buildPi: build.buildPi });
        }
      }
    }

    beam = [...nextCandidates.values()]
      .sort((left, right) => {
        const leftChanges = upgradeChanges(currentUpgrades, left.upgrades).length;
        const rightChanges = upgradeChanges(currentUpgrades, right.upgrades).length;
        return (
          advisorScore(left.buildPi, safeTarget, leftChanges) -
          advisorScore(right.buildPi, safeTarget, rightChanges)
        );
      })
      .slice(0, 90);
  }

  const bestUnderTarget = beam.find((candidate) => candidate.buildPi <= safeTarget);
  const best = bestUnderTarget ??
    beam[0] ?? { upgrades: currentUpgrades, buildPi: currentBuild.buildPi };

  return {
    targetPi: safeTarget,
    buildPi: best.buildPi,
    gap: safeTarget - best.buildPi,
    isAboveTarget: best.buildPi > safeTarget,
    upgrades: best.upgrades,
    changes: upgradeChanges(currentUpgrades, best.upgrades),
  };
}

function applySuspension(vehicle: VehicleInput, suspension: UpgradeSuspension) {
  if (suspension === 'stock') {
    return vehicle;
  }

  const scale = suspensionSpringScale[suspension];
  const isRally = suspension === 'rally';
  const rangeShift = suspension === 'race' || suspension === 'drift' ? 2 : 1;
  const applyRideRange = (min: number, max: number) => {
    const rideMin = isRally ? min + 3 : Math.max(3, min - rangeShift);
    const rideMax = isRally ? max + 6 : Math.max(rideMin + 4, max - rangeShift);

    return { min: rideMin, max: rideMax };
  };
  const frontRange = applyRideRange(
    vehicle.rideHeightMinFront ?? vehicle.rideHeightMin,
    vehicle.rideHeightMaxFront ?? vehicle.rideHeightMax
  );
  const rearRange = applyRideRange(
    vehicle.rideHeightMinRear ?? vehicle.rideHeightMin,
    vehicle.rideHeightMaxRear ?? vehicle.rideHeightMax
  );

  return {
    ...vehicle,
    rideHeightMin: clampFH6Value('rideHeightMin', Math.min(frontRange.min, rearRange.min)),
    rideHeightMax: clampFH6Value('rideHeightMax', Math.max(frontRange.max, rearRange.max)),
    rideHeightMinFront: clampFH6Value('rideHeightMinFront', frontRange.min),
    rideHeightMaxFront: clampFH6Value('rideHeightMaxFront', frontRange.max),
    rideHeightMinRear: clampFH6Value('rideHeightMinRear', rearRange.min),
    rideHeightMaxRear: clampFH6Value('rideHeightMaxRear', rearRange.max),
    springRateMinFront: clampFH6Value('springRateMinFront', vehicle.springRateMinFront * scale),
    springRateMaxFront: clampFH6Value('springRateMaxFront', vehicle.springRateMaxFront * scale),
    springRateMinRear: clampFH6Value('springRateMinRear', vehicle.springRateMinRear * scale),
    springRateMaxRear: clampFH6Value('springRateMaxRear', vehicle.springRateMaxRear * scale),
  };
}

function drivetrainPiAdd(basePi: number, drivetrain: UpgradeDrivetrain) {
  if (drivetrain === 'stock') return 0;
  if (drivetrain === 'AWD') {
    if (basePi < 300) return 516;
    if (basePi < 400) return 260;
    if (basePi < 500) return 140;
    if (basePi < 600) return 75;
    return 34;
  }

  if (basePi < 300) return 90;
  if (basePi < 400) return 50;
  return drivetrain === 'RWD' ? 8 : 4;
}

export function applyUpgradeSelections(
  baseVehicle: VehicleInput,
  upgradeInput?: Partial<UpgradeSelections>
): VehicleInput {
  const baseUpgrades = normalizeUpgradeSelections(baseVehicle.baseUpgrades);
  const upgrades = ensureUpgradeSelectionsRespectBase(upgradeInput, baseUpgrades);
  const baseParts = normalizeInstalledUpgradeParts(baseVehicle.baseParts);
  const installedParts = ensureInstalledPartsRespectBase(
    normalizeInstalledUpgradeParts(baseVehicle.installedParts),
    baseParts
  );
  const enginePartsActive = hasEnginePartDelta(baseParts.engine, installedParts.engine);
  const transmissionDelta = transmissionPartDelta(baseParts.drivetrain, installedParts.drivetrain);
  const differentialDelta = differentialPartDelta(baseParts.drivetrain, installedParts.drivetrain);
  const transmissionPartsActive = transmissionDelta > 0;
  const differentialPartsActive = differentialDelta > 0;
  const basePowerContribution = engineLevelContribution(baseParts.engine, enginePowerWeights);
  const installedPowerContribution = engineLevelContribution(
    installedParts.engine,
    enginePowerWeights
  );
  const baseTorqueContribution = engineLevelContribution(baseParts.engine, engineTorqueWeights);
  const installedTorqueContribution = engineLevelContribution(
    installedParts.engine,
    engineTorqueWeights
  );
  const enginePiDelta = Math.max(
    0,
    Math.round(enginePiContribution(installedParts.engine) - enginePiContribution(baseParts.engine))
  );
  const clutchPiDelta = Math.max(
    0,
    (partRank(installedParts.drivetrain.clutch) - partRank(baseParts.drivetrain.clutch)) * 4
  );
  const drivelinePiDelta = Math.max(
    0,
    (partRank(installedParts.drivetrain.driveline) - partRank(baseParts.drivetrain.driveline)) * 5
  );
  const transmissionPiDelta = transmissionDelta * 8;
  const differentialPiDelta = differentialDelta * 4;
  const widthAdd = Math.max(0, widthAdds[upgrades.tireWidth] - widthAdds[baseUpgrades.tireWidth]);
  const drivetrain = upgrades.drivetrain === 'stock' ? baseVehicle.drivetrain : upgrades.drivetrain;
  const drivetrainPi = Math.max(
    0,
    drivetrainPiAdd(baseVehicle.sourcePi, upgrades.drivetrain) -
      drivetrainPiAdd(baseVehicle.sourcePi, baseUpgrades.drivetrain)
  );
  const powerMultiplier = enginePartsActive
    ? 1 + Math.max(0, installedPowerContribution - basePowerContribution)
    : powerMultipliers[upgrades.power] / powerMultipliers[baseUpgrades.power];
  const torqueMultiplier = enginePartsActive
    ? 1 + Math.max(0, installedTorqueContribution - baseTorqueContribution)
    : torqueMultipliers[upgrades.power] / torqueMultipliers[baseUpgrades.power];
  const weightMultiplier =
    weightMultipliers[upgrades.weightReduction] / weightMultipliers[baseUpgrades.weightReduction];
  const transmissionGearAdd = transmissionPartsActive
    ? 0
    : Math.max(
        0,
        transmissionGearAdds[upgrades.transmission] -
          transmissionGearAdds[baseUpgrades.transmission]
      );
  const suspensionToApply =
    upgrades.suspension === baseUpgrades.suspension ? 'stock' : upgrades.suspension;
  const pi =
    baseVehicle.sourcePi +
    (enginePartsActive
      ? enginePiDelta
      : Math.max(0, piAdds.power[upgrades.power] - piAdds.power[baseUpgrades.power])) +
    Math.max(
      0,
      piAdds.weightReduction[upgrades.weightReduction] -
        piAdds.weightReduction[baseUpgrades.weightReduction]
    ) +
    Math.max(
      0,
      piAdds.tireCompound[upgrades.tireCompound] - piAdds.tireCompound[baseUpgrades.tireCompound]
    ) +
    Math.max(0, piAdds.tireWidth[upgrades.tireWidth] - piAdds.tireWidth[baseUpgrades.tireWidth]) +
    drivetrainPi +
    Math.max(0, piAdds.aero[upgrades.aero] - piAdds.aero[baseUpgrades.aero]) +
    (transmissionPartsActive
      ? transmissionPiDelta
      : Math.max(
          0,
          piAdds.transmission[upgrades.transmission] -
            piAdds.transmission[baseUpgrades.transmission]
        )) +
    Math.max(
      0,
      piAdds.suspension[upgrades.suspension] - piAdds.suspension[baseUpgrades.suspension]
    ) +
    Math.max(
      0,
      piAdds.antiRollBars[upgrades.antiRollBars] - piAdds.antiRollBars[baseUpgrades.antiRollBars]
    ) +
    Math.max(0, piAdds.brakes[upgrades.brakes] - piAdds.brakes[baseUpgrades.brakes]) +
    (differentialPartsActive
      ? differentialPiDelta
      : Math.max(
          0,
          piAdds.differential[upgrades.differential] -
            piAdds.differential[baseUpgrades.differential]
        )) +
    clutchPiDelta +
    drivelinePiDelta;

  const withCoreUpgrades: VehicleInput = {
    ...baseVehicle,
    baseUpgrades,
    baseParts,
    installedParts,
    upgrades,
    drivetrain,
    tireCompound: upgrades.tireCompound,
    horsepower: clampFH6Value('horsepower', Math.round(baseVehicle.horsepower * powerMultiplier)),
    torqueNm: clampFH6Value('torqueNm', Math.round(baseVehicle.torqueNm * torqueMultiplier)),
    weightKg: clampFH6Value('weightKg', Math.round(baseVehicle.weightKg * weightMultiplier)),
    frontWeightPercent: clampFH6Value(
      'frontWeightPercent',
      baseVehicle.frontWeightPercent + (drivetrain === 'AWD' ? 1 : drivetrain === 'FWD' ? 2 : -1)
    ),
    frontTireWidth: clampFH6Value('frontTireWidth', baseVehicle.frontTireWidth + widthAdd),
    rearTireWidth: clampFH6Value(
      'rearTireWidth',
      baseVehicle.rearTireWidth +
        widthAdd +
        (drivetrain === 'RWD' && upgrades.tireWidth !== 'stock' ? 10 : 0)
    ),
    gearCount: clampFH6Value(
      'gearCount',
      transmissionPartsActive
        ? upgradedTransmissionGearCount(
            baseVehicle.gearCount,
            installedParts.drivetrain.transmission
          )
        : upgrades.transmission === 'drift4'
          ? 4
          : Math.max(baseVehicle.gearCount, baseVehicle.gearCount + transmissionGearAdd)
    ),
    frontAero: upgrades.aero === 'front' || upgrades.aero === 'race' || baseVehicle.frontAero,
    rearAero: upgrades.aero === 'rear' || upgrades.aero === 'race' || baseVehicle.rearAero,
    buildPi: clampFH6Value('buildPi', pi),
    specSource: 'upgrades',
  };

  return sanitizeVehicleForFH6(applySuspension(withCoreUpgrades, suspensionToApply));
}

export function applyInstalledUpgradeParts(
  baseVehicle: VehicleInput,
  partInput?: Partial<InstalledUpgradeParts>
): VehicleInput {
  const baseUpgrades = normalizeUpgradeSelections(baseVehicle.baseUpgrades);
  const baseParts = normalizeInstalledUpgradeParts(baseVehicle.baseParts);
  const requestedParts = normalizeInstalledUpgradeParts(partInput ?? baseVehicle.installedParts);
  const installedParts = ensureInstalledPartsRespectBase(requestedParts, baseParts);
  const aggregateUpgrades = upgradeSelectionsFromInstalledParts(installedParts);
  const upgrades = ensureUpgradeSelectionsRespectBase(
    {
      ...baseVehicle.upgrades,
      ...aggregateUpgrades,
    },
    baseUpgrades
  );

  return sanitizeVehicleForFH6(
    applyUpgradeSelections(
      {
        ...baseVehicle,
        baseUpgrades,
        baseParts,
        installedParts,
        upgrades,
      },
      upgrades
    )
  );
}
