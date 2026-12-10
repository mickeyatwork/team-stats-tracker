/**
 * Goal Details Metadata & Analytics
 * Defines structured options for how a team goal was scored:
 * - finish_type: body part used ("Scored With")
 * - goal_source: build-up / origin ("Build-Up", grouped into Open Play vs Set Pieces)
 * - finish_style: optional highlight technique ("Finish Style")
 * - goal_note: optional short free-text note
 */

export const FINISH_TYPES = [
  { key: 'right_foot', label: 'Right Foot', shortLabel: 'R. Foot', color: '#2563eb' },
  { key: 'left_foot', label: 'Left Foot', shortLabel: 'L. Foot', color: '#7c3aed' },
  { key: 'right_leg', label: 'Right Leg', shortLabel: 'R. Leg', color: '#0891b2' },
  { key: 'left_leg', label: 'Left Leg', shortLabel: 'L. Leg', color: '#0d9488' },
  { key: 'header', label: 'Header', shortLabel: 'Header', color: '#ea580c' },
  { key: 'body', label: 'Body / Other', shortLabel: 'Body', color: '#64748b' }
];

export const GOAL_SOURCES = [
  // Open Play
  { key: 'team_play', label: 'Team Play', shortLabel: 'Team Play', category: 'open_play', color: '#10b981' },
  { key: 'counter_attack', label: 'Counter-Attack', shortLabel: 'Counter', category: 'open_play', color: '#f59e0b' },
  { key: 'solo_run', label: 'Solo Run', shortLabel: 'Solo Run', category: 'open_play', color: '#ea580c' },
  { key: 'cross', label: 'Cross / Cut-Back', shortLabel: 'Cross', category: 'open_play', color: '#0ea5e9' },
  { key: 'rebound', label: 'Rebound / Scramble', shortLabel: 'Rebound', category: 'open_play', color: '#6366f1' },
  { key: 'high_press', label: 'High Press / Error', shortLabel: 'High Press', category: 'open_play', color: '#ec4899' },
  { key: 'long_ball', label: 'Long Ball / Direct', shortLabel: 'Long Ball', category: 'open_play', color: '#14b8a6' },
  // Set Pieces
  { key: 'corner', label: 'Corner', shortLabel: 'Corner', category: 'set_piece', color: '#7c3aed' },
  { key: 'free_kick', label: 'Free-Kick', shortLabel: 'Free-Kick', category: 'set_piece', color: '#8b5cf6' },
  { key: 'penalty', label: 'Penalty', shortLabel: 'Penalty', category: 'set_piece', color: '#dc2626' },
  { key: 'throw_in', label: 'Throw-In', shortLabel: 'Throw-In', category: 'set_piece', color: '#9333ea' }
];

export const OPEN_PLAY_SOURCES = GOAL_SOURCES.filter((s) => s.category === 'open_play');
export const SET_PIECE_SOURCES = GOAL_SOURCES.filter((s) => s.category === 'set_piece');

export const FINISH_STYLES = [
  { key: 'volley', label: 'Volley', shortLabel: 'Volley', isHighlight: true, color: '#d97706' },
  { key: 'half_volley', label: 'Half-Volley', shortLabel: 'Half-Volley', isHighlight: true, color: '#ea580c' },
  { key: 'bicycle_kick', label: 'Overhead / Bicycle', shortLabel: 'Overhead', isHighlight: true, color: '#db2777' },
  { key: 'chip_lob', label: 'Chip / Lob', shortLabel: 'Chip / Lob', isHighlight: true, color: '#0891b2' },
  { key: 'curler', label: 'Curler / Finesse', shortLabel: 'Curler', isHighlight: true, color: '#7c3aed' },
  { key: 'screamer', label: 'Screamer / Rocket', shortLabel: 'Screamer', isHighlight: true, color: '#dc2626' },
  { key: 'backheel', label: 'Backheel / Flick', shortLabel: 'Backheel', isHighlight: true, color: '#9333ea' },
  { key: 'tap_in', label: 'Tap-In', shortLabel: 'Tap-In', isHighlight: false, color: '#64748b' }
];

const FINISH_TYPE_MAP = Object.fromEntries(FINISH_TYPES.map((f) => [f.key, f]));
const GOAL_SOURCE_MAP = Object.fromEntries(GOAL_SOURCES.map((s) => [s.key, s]));
const FINISH_STYLE_MAP = Object.fromEntries(FINISH_STYLES.map((s) => [s.key, s]));

export const getFinishTypeMeta = (key) => (key ? FINISH_TYPE_MAP[key] || null : null);
export const getGoalSourceMeta = (key) => (key ? GOAL_SOURCE_MAP[key] || null : null);
export const getFinishStyleMeta = (key) => (key ? FINISH_STYLE_MAP[key] || null : null);

export const isSetPieceSource = (key) => {
  const meta = getGoalSourceMeta(key);
  return meta?.category === 'set_piece';
};

export const hasAnyGoalDetails = (evt) => Boolean(
  evt && (evt.finish_type || evt.goal_source || evt.finish_style || (evt.goal_note && evt.goal_note.trim()))
);

/**
 * Aggregates Goal Details metrics and Goal Dynamics leaders across a set of team goal_events.
 * @param {Array} teamGoalEvents - goal_events already filtered to team goals (scorer_id !== 'OPPONENT')
 * @param {Array} squad - array of player objects ({ id, name })
 */
export const summarizeGoalDetails = (teamGoalEvents = [], squad = []) => {
  const finishCountMap = {};
  const sourceCountMap = {};
  const styleCountMap = {};

  let totalTagged = 0;
  let taggedFinishCount = 0;
  let taggedSourceCount = 0;
  let taggedStyleCount = 0;
  let openPlayCount = 0;
  let setPieceCount = 0;

  const headerCountsByPlayer = {};
  const setPieceCountsByPlayer = {};
  const highlightCountsByPlayer = {};
  const footCountsByPlayer = {}; // { [pid]: { left: 0, right: 0 } }

  teamGoalEvents.forEach((evt) => {
    if (!evt || evt.scorer_id === 'OPPONENT') return;
    const pid = evt.scorer_id && evt.scorer_id !== 'UNASSIGNED' ? evt.scorer_id : null;

    if (hasAnyGoalDetails(evt)) totalTagged++;

    const finishMeta = getFinishTypeMeta(evt.finish_type);
    if (finishMeta) {
      taggedFinishCount++;
      finishCountMap[finishMeta.key] = (finishCountMap[finishMeta.key] || 0) + 1;

      if (pid) {
        if (finishMeta.key === 'header') {
          headerCountsByPlayer[pid] = (headerCountsByPlayer[pid] || 0) + 1;
        }
        if (finishMeta.key === 'left_foot' || finishMeta.key === 'right_foot') {
          if (!footCountsByPlayer[pid]) footCountsByPlayer[pid] = { left: 0, right: 0 };
          if (finishMeta.key === 'left_foot') footCountsByPlayer[pid].left++;
          if (finishMeta.key === 'right_foot') footCountsByPlayer[pid].right++;
        }
      }
    }

    const sourceMeta = getGoalSourceMeta(evt.goal_source);
    if (sourceMeta) {
      taggedSourceCount++;
      sourceCountMap[sourceMeta.key] = (sourceCountMap[sourceMeta.key] || 0) + 1;
      if (sourceMeta.category === 'set_piece') {
        setPieceCount++;
        if (pid) {
          setPieceCountsByPlayer[pid] = (setPieceCountsByPlayer[pid] || 0) + 1;
        }
      } else {
        openPlayCount++;
      }
    }

    const styleMeta = getFinishStyleMeta(evt.finish_style);
    if (styleMeta) {
      taggedStyleCount++;
      styleCountMap[styleMeta.key] = (styleCountMap[styleMeta.key] || 0) + 1;
      if (styleMeta.isHighlight && pid) {
        highlightCountsByPlayer[pid] = (highlightCountsByPlayer[pid] || 0) + 1;
      }
    }
  });

  const finishCounts = FINISH_TYPES
    .map((meta) => {
      const count = finishCountMap[meta.key] || 0;
      const percent = taggedFinishCount > 0 ? Math.round((count / taggedFinishCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0);

  const sourceCounts = GOAL_SOURCES
    .map((meta) => {
      const count = sourceCountMap[meta.key] || 0;
      const percent = taggedSourceCount > 0 ? Math.round((count / taggedSourceCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const styleCounts = FINISH_STYLES
    .map((meta) => {
      const count = styleCountMap[meta.key] || 0;
      const percent = taggedStyleCount > 0 ? Math.round((count / taggedStyleCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const openPlayPercent = taggedSourceCount > 0 ? Math.round((openPlayCount / taggedSourceCount) * 100) : 0;
  const setPiecePercent = taggedSourceCount > 0 ? 100 - openPlayPercent : 0;

  const getPlayerName = (pid) => {
    const p = squad.find((s) => String(s.id) === String(pid));
    return p ? p.name : 'Unknown';
  };

  const buildTopLeaders = (countMap) => {
    const ranked = Object.entries(countMap)
      .map(([pid, count]) => ({ id: pid, name: getPlayerName(pid), count }))
      .sort((a, b) => b.count - a.count);
    if (ranked.length === 0) return [];
    const top = ranked[0].count;
    return ranked.filter((p) => p.count === top);
  };

  const aerialLeaders = buildTopLeaders(headerCountsByPlayer);
  const setPieceLeaders = buildTopLeaders(setPieceCountsByPlayer);
  const highlightReelLeaders = buildTopLeaders(highlightCountsByPlayer);

  // Two-Footed: players who scored at least 1 left-foot and 1 right-foot goal
  // Ranked by min(left, right) (balance), then total (left + right)
  const twoFootedCandidates = Object.entries(footCountsByPlayer)
    .filter(([, c]) => c.left > 0 && c.right > 0)
    .map(([pid, c]) => ({
      id: pid,
      name: getPlayerName(pid),
      left: c.left,
      right: c.right,
      minSide: Math.min(c.left, c.right),
      total: c.left + c.right
    }))
    .sort((a, b) => b.minSide - a.minSide || b.total - a.total);

  const twoFootedLeaders = twoFootedCandidates.length > 0
    ? twoFootedCandidates.filter(
        (p) => p.minSide === twoFootedCandidates[0].minSide && p.total === twoFootedCandidates[0].total
      )
    : [];

  return {
    totalTagged,
    taggedFinishCount,
    taggedSourceCount,
    taggedStyleCount,
    openPlayCount,
    setPieceCount,
    openPlayPercent,
    setPiecePercent,
    finishCounts,
    sourceCounts,
    styleCounts,
    aerialLeaders,
    setPieceLeaders,
    twoFootedLeaders,
    highlightReelLeaders
  };
};

/**
 * Aggregates Conceded Goal Build-Up / Origin across opponent goal_events (scorer_id === 'OPPONENT').
 * @param {Array} opponentGoalEvents
 */
export const summarizeConcededGoals = (opponentGoalEvents = []) => {
  const sourceCountMap = {};
  let totalTagged = 0;
  let taggedSourceCount = 0;
  let openPlayCount = 0;
  let setPieceCount = 0;

  opponentGoalEvents.forEach((evt) => {
    if (!evt || evt.scorer_id !== 'OPPONENT') return;
    if (evt.goal_source || (evt.goal_note && evt.goal_note.trim())) {
      totalTagged++;
    }
    const sourceMeta = getGoalSourceMeta(evt.goal_source);
    if (sourceMeta) {
      taggedSourceCount++;
      sourceCountMap[sourceMeta.key] = (sourceCountMap[sourceMeta.key] || 0) + 1;
      if (sourceMeta.category === 'set_piece') setPieceCount++;
      else openPlayCount++;
    }
  });

  const sourceCounts = GOAL_SOURCES
    .map((meta) => {
      const count = sourceCountMap[meta.key] || 0;
      const percent = taggedSourceCount > 0 ? Math.round((count / taggedSourceCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const openPlayPercent = taggedSourceCount > 0 ? Math.round((openPlayCount / taggedSourceCount) * 100) : 0;
  const setPiecePercent = taggedSourceCount > 0 ? 100 - openPlayPercent : 0;

  return {
    totalTagged,
    taggedSourceCount,
    openPlayCount,
    setPieceCount,
    openPlayPercent,
    setPiecePercent,
    sourceCounts
  };
};
