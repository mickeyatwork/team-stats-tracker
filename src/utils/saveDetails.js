/**
 * Goalkeeper Save Details Metadata & Analytics
 * Defines structured options for per-save metadata stored in `save_events`:
 * - save_type: how the save was made
 * - shot_situation: type of shot faced
 */

export const SAVE_TYPES = [
  { key: 'catch', label: 'Clean Catch', shortLabel: 'Catch', isHighlight: false, color: '#10b981' },
  { key: 'diving', label: 'Diving Save', shortLabel: 'Diving', isHighlight: true, color: '#2563eb' },
  { key: 'reflex', label: 'Reflex / Point-Blank', shortLabel: 'Reflex', isHighlight: true, color: '#ea580c' },
  { key: 'tip_over', label: 'Fingertip / Tip Over', shortLabel: 'Fingertip', isHighlight: true, color: '#7c3aed' },
  { key: 'foot_save', label: 'Foot / Leg Save', shortLabel: 'Foot Save', isHighlight: true, color: '#0891b2' },
  { key: 'parry', label: 'Parry / Block', shortLabel: 'Parry', isHighlight: false, color: '#64748b' }
];

export const SHOT_SITUATIONS = [
  { key: 'one_on_one', label: '1-on-1', shortLabel: '1-on-1', isHighlight: true, color: '#db2777' },
  { key: 'close_range', label: 'Close Range', shortLabel: 'Close Range', isHighlight: false, color: '#f59e0b' },
  { key: 'long_range', label: 'Long Range', shortLabel: 'Long Range', isHighlight: false, color: '#0ea5e9' },
  { key: 'rebound', label: 'Rebound / Follow-Up', shortLabel: 'Rebound', isHighlight: true, color: '#6366f1' },
  { key: 'free_kick', label: 'Free-Kick', shortLabel: 'Free-Kick', isHighlight: false, color: '#8b5cf6' },
  { key: 'penalty', label: 'Penalty', shortLabel: 'Penalty', isHighlight: true, color: '#dc2626' }
];

const SAVE_TYPE_MAP = Object.fromEntries(SAVE_TYPES.map((s) => [s.key, s]));
const SHOT_SITUATION_MAP = Object.fromEntries(SHOT_SITUATIONS.map((s) => [s.key, s]));

export const getSaveTypeMeta = (key) => (key ? SAVE_TYPE_MAP[key] || null : null);
export const getShotSituationMeta = (key) => (key ? SHOT_SITUATION_MAP[key] || null : null);

export const hasAnySaveDetails = (evt) => Boolean(evt && (evt.save_type || evt.shot_situation));

export const isHighlightSave = (evt) => {
  if (!evt) return false;
  const typeMeta = getSaveTypeMeta(evt.save_type);
  const sitMeta = getShotSituationMeta(evt.shot_situation);
  return Boolean(typeMeta?.isHighlight || sitMeta?.isHighlight);
};

/**
 * Aggregates Goalkeeper Save Details and Big-Game Keeper leaders across save_events.
 */
export const summarizeSaveDetails = (saveEvents = [], squad = []) => {
  const typeCountMap = {};
  const sitCountMap = {};
  const highlightCountsByPlayer = {};

  let totalEvents = 0;
  let totalTagged = 0;
  let taggedTypeCount = 0;
  let taggedSituationCount = 0;

  saveEvents.forEach((evt) => {
    if (!evt) return;
    totalEvents++;
    if (hasAnySaveDetails(evt)) totalTagged++;

    const typeMeta = getSaveTypeMeta(evt.save_type);
    if (typeMeta) {
      taggedTypeCount++;
      typeCountMap[typeMeta.key] = (typeCountMap[typeMeta.key] || 0) + 1;
    }

    const sitMeta = getShotSituationMeta(evt.shot_situation);
    if (sitMeta) {
      taggedSituationCount++;
      sitCountMap[sitMeta.key] = (sitCountMap[sitMeta.key] || 0) + 1;
    }

    if (evt.player_id && isHighlightSave(evt)) {
      highlightCountsByPlayer[evt.player_id] = (highlightCountsByPlayer[evt.player_id] || 0) + 1;
    }
  });

  const typeCounts = SAVE_TYPES
    .map((meta) => {
      const count = typeCountMap[meta.key] || 0;
      const percent = taggedTypeCount > 0 ? Math.round((count / taggedTypeCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const situationCounts = SHOT_SITUATIONS
    .map((meta) => {
      const count = sitCountMap[meta.key] || 0;
      const percent = taggedSituationCount > 0 ? Math.round((count / taggedSituationCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const getPlayerName = (pid) => {
    const p = squad.find((s) => String(s.id) === String(pid));
    return p ? p.name : 'Unknown';
  };

  const rankedKeepers = Object.entries(highlightCountsByPlayer)
    .map(([pid, count]) => ({ id: pid, name: getPlayerName(pid), count }))
    .sort((a, b) => b.count - a.count);
  const topHighlight = rankedKeepers.length > 0 ? rankedKeepers[0].count : 0;
  const bigGameKeeperLeaders = rankedKeepers.filter((p) => p.count === topHighlight);

  return {
    totalEvents,
    totalTagged,
    taggedTypeCount,
    taggedSituationCount,
    typeCounts,
    situationCounts,
    bigGameKeeperLeaders
  };
};
