/**
 * Shot position & outcome analytics (Phase 1: zones, channels, accuracy; Phase 2: geometric xG).
 * Uses normalized 0..100 full-pitch coordinates matching PitchShotMap.jsx:
 * - x: 0 (left touchline) -> 50 (goal center) -> 100 (right touchline)
 * - y: 0 (attacking goal line) -> 50 (halfway line) -> 100 (own goal line)
 */

export const ZONE_LABELS = {
  six_yard: '6-Yard Box',
  penalty_box: 'Penalty Box',
  edge_of_box: 'Edge of Box',
  wide_box: 'Wide / Tight Angle',
  long_range: 'Long Range',
  own_half: 'Own Half'
};

export const PITCH_DIMENSIONS_BY_VARIANT = {
  '5-a-side': { length: 36.5, width: 27.5, goalWidth: 3.66 },
  '7-a-side': { length: 55, width: 36.5, goalWidth: 3.66 },
  '9-a-side': { length: 73, width: 46, goalWidth: 4.88 },
  '11-a-side': { length: 105, width: 68, goalWidth: 7.32 }
};

export function getPitchDimensions(matchVariant) {
  return PITCH_DIMENSIONS_BY_VARIANT[matchVariant] || PITCH_DIMENSIONS_BY_VARIANT['7-a-side'];
}

export function hasShotCoordinates(shot) {
  return typeof shot?.pitch_x === 'number' && Number.isFinite(shot.pitch_x) &&
    typeof shot?.pitch_y === 'number' && Number.isFinite(shot.pitch_y);
}

export function isInsideBox(pitchX, pitchY) {
  if (typeof pitchX !== 'number' || typeof pitchY !== 'number') return false;
  return pitchY <= 15.8 && pitchX >= 20.4 && pitchX <= 79.6;
}

export function classifyShotZone(pitchX, pitchY) {
  if (typeof pitchX !== 'number' || typeof pitchY !== 'number') return null;
  if (pitchY > 50) return 'own_half';
  if (pitchY <= 5.3 && pitchX >= 36.5 && pitchX <= 63.5) return 'six_yard';
  if (pitchY <= 15.8 && pitchX >= 20.4 && pitchX <= 79.6) return 'penalty_box';
  if (pitchY <= 25 && pitchX >= 20.4 && pitchX <= 79.6) return 'edge_of_box';
  if (pitchY <= 15.8) return 'wide_box';
  return 'long_range';
}

export function classifyShotChannel(pitchX) {
  if (typeof pitchX !== 'number') return null;
  if (pitchX < 35) return 'left';
  if (pitchX <= 65) return 'center';
  return 'right';
}

/**
 * Computes distance to goal center (meters) and shooting angle (radians)
 * subtended by the two goalposts for a given match format.
 */
export function getShotGeometry(pitchX, pitchY, matchVariant = '7-a-side') {
  if (typeof pitchX !== 'number' || typeof pitchY !== 'number') return null;
  const dims = getPitchDimensions(matchVariant);
  const dx = ((pitchX - 50) / 100) * dims.width;
  const dy = Math.max(0.25, (pitchY / 100) * dims.length);
  const distanceMeters = Math.hypot(dx, dy);

  const halfGoal = dims.goalWidth / 2;
  const leftAngle = Math.atan2(dy, -halfGoal - dx);
  const rightAngle = Math.atan2(dy, halfGoal - dx);
  const angleRadians = Math.abs(leftAngle - rightAngle);

  return {
    distanceMeters: Number(distanceMeters.toFixed(1)),
    angleRadians
  };
}

/**
 * Geometric baseline xG model based on distance to goal and goalmouth angle.
 * Returns null if coordinates are missing.
 */
export function calculateShotXG(pitchX, pitchY, matchVariant = '7-a-side') {
  const geom = getShotGeometry(pitchX, pitchY, matchVariant);
  if (!geom) return null;

  const logit = -1.8 + (1.9 * geom.angleRadians) - (0.11 * geom.distanceMeters);
  const raw = 1 / (1 + Math.exp(-logit));
  const clamped = Math.max(0.01, Math.min(0.90, raw));
  return Number(clamped.toFixed(2));
}

export function summarizeShots(events = [], matchVariantByMatchId = null) {
  let scored = 0;
  let saved = 0;
  let missed = 0;
  let blocked = 0;
  let mappedCount = 0;
  let mappedScored = 0;
  let insideBoxCount = 0;
  let outsideBoxCount = 0;
  let totalXG = 0;

  const zones = {
    six_yard: { total: 0, scored: 0 },
    penalty_box: { total: 0, scored: 0 },
    edge_of_box: { total: 0, scored: 0 },
    wide_box: { total: 0, scored: 0 },
    long_range: { total: 0, scored: 0 },
    own_half: { total: 0, scored: 0 }
  };

  const channels = {
    left: { total: 0, scored: 0 },
    center: { total: 0, scored: 0 },
    right: { total: 0, scored: 0 }
  };

  events.forEach((evt) => {
    const res = evt?.result;
    if (res === 'scored') scored += 1;
    else if (res === 'saved') saved += 1;
    else if (res === 'missed') missed += 1;
    else if (res === 'blocked') blocked += 1;

    if (hasShotCoordinates(evt)) {
      mappedCount += 1;
      if (res === 'scored') mappedScored += 1;

      const variant =
        (matchVariantByMatchId && matchVariantByMatchId.get(String(evt.match_id))) ||
        evt.match_variant ||
        '7-a-side';
      const shotXG = typeof evt.xg === 'number' ? evt.xg : calculateShotXG(evt.pitch_x, evt.pitch_y, variant);
      if (typeof shotXG === 'number') {
        totalXG += shotXG;
      }

      if (isInsideBox(evt.pitch_x, evt.pitch_y)) {
        insideBoxCount += 1;
      } else {
        outsideBoxCount += 1;
      }

      const zone = classifyShotZone(evt.pitch_x, evt.pitch_y);
      if (zone && zones[zone]) {
        zones[zone].total += 1;
        if (res === 'scored') zones[zone].scored += 1;
      }

      const channel = classifyShotChannel(evt.pitch_x);
      if (channel && channels[channel]) {
        channels[channel].total += 1;
        if (res === 'scored') channels[channel].scored += 1;
      }
    }
  });

  const total = events.length;
  const onTarget = scored + saved;
  const accuracyPct = total > 0 ? Math.round((onTarget / total) * 100) : 0;
  const insideBoxPct = mappedCount > 0 ? Math.round((insideBoxCount / mappedCount) * 100) : null;
  const roundedTotalXG = mappedCount > 0 ? Number(totalXG.toFixed(2)) : null;
  const xgPerShot = mappedCount > 0 ? Number((totalXG / mappedCount).toFixed(2)) : null;
  const xgDiff = mappedCount > 0 ? Number((mappedScored - totalXG).toFixed(2)) : null;

  return {
    total,
    mappedCount,
    mappedScored,
    scored,
    saved,
    missed,
    blocked,
    onTarget,
    accuracyPct,
    insideBoxCount,
    outsideBoxCount,
    insideBoxPct,
    totalXG: roundedTotalXG,
    xgPerShot,
    xgDiff,
    zones,
    channels
  };
}
