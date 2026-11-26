/**
 * Shot position & outcome analytics (Phase 1: zones, channels, accuracy).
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

export function summarizeShots(events = []) {
  let scored = 0;
  let saved = 0;
  let missed = 0;
  let blocked = 0;
  let mappedCount = 0;
  let insideBoxCount = 0;
  let outsideBoxCount = 0;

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

  return {
    total,
    mappedCount,
    scored,
    saved,
    missed,
    blocked,
    onTarget,
    accuracyPct,
    insideBoxCount,
    outsideBoxCount,
    insideBoxPct,
    zones,
    channels
  };
}
