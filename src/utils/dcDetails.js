/**
 * Defensive Contribution (DC) Details Metadata & Analytics
 * Defines structured options for per-DC metadata stored in `dc_events`:
 * - dc_type: defensive action type
 * - dc_highlight: optional gender-neutral highlight tag (gated by DC_HIGHLIGHTS flag)
 */

export const DC_TYPES = [
  { key: 'tackle', label: 'Tackle', shortLabel: 'Tackle', color: '#2563eb' },
  { key: 'interception', label: 'Interception', shortLabel: 'Interception', color: '#7c3aed' },
  { key: 'block', label: 'Block', shortLabel: 'Block', color: '#ea580c' },
  { key: 'clearance', label: 'Clearance', shortLabel: 'Clearance', color: '#0891b2' },
  { key: 'aerial_duel', label: 'Aerial Duel', shortLabel: 'Aerial Duel', color: '#10b981' },
  { key: 'claim', label: 'Cross / High Claim', shortLabel: 'High Claim', color: '#0d9488' }
];

export const DC_HIGHLIGHTS = [
  { key: 'goal_line_clearance', label: 'Goal-Line Clearance', shortLabel: 'Goal-Line', impliedType: 'clearance', color: '#dc2626' },
  { key: 'last_ditch_tackle', label: 'Last-Ditch Tackle', shortLabel: 'Last-Ditch', impliedType: 'tackle', color: '#db2777' },
  { key: 'crucial_block', label: 'Crucial Block', shortLabel: 'Crucial Block', impliedType: 'block', color: '#d97706' }
];

const DC_TYPE_MAP = Object.fromEntries(DC_TYPES.map((d) => [d.key, d]));
const DC_HIGHLIGHT_MAP = Object.fromEntries(DC_HIGHLIGHTS.map((d) => [d.key, d]));

export const getDCTypeMeta = (key) => (key ? DC_TYPE_MAP[key] || null : null);
export const getDCHighlightMeta = (key) => (key ? DC_HIGHLIGHT_MAP[key] || null : null);

export const hasAnyDCDetails = (evt) => Boolean(evt && (evt.dc_type || evt.dc_highlight));

/**
 * Aggregates Defensive Contribution details and leaders across dc_events.
 */
export const summarizeDCDetails = (dcEvents = [], squad = []) => {
  const typeCountMap = {};
  const highlightCountMap = {};

  const tacklesByPlayer = {};
  const interceptionsByPlayer = {};
  const highlightsByPlayer = {};

  let totalEvents = 0;
  let totalTagged = 0;
  let taggedTypeCount = 0;
  let taggedHighlightCount = 0;

  dcEvents.forEach((evt) => {
    if (!evt) return;
    totalEvents++;
    if (hasAnyDCDetails(evt)) totalTagged++;

    const typeMeta = getDCTypeMeta(evt.dc_type);
    if (typeMeta) {
      taggedTypeCount++;
      typeCountMap[typeMeta.key] = (typeCountMap[typeMeta.key] || 0) + 1;
      if (evt.player_id) {
        if (typeMeta.key === 'tackle') {
          tacklesByPlayer[evt.player_id] = (tacklesByPlayer[evt.player_id] || 0) + 1;
        } else if (typeMeta.key === 'interception') {
          interceptionsByPlayer[evt.player_id] = (interceptionsByPlayer[evt.player_id] || 0) + 1;
        }
      }
    }

    const hlMeta = getDCHighlightMeta(evt.dc_highlight);
    if (hlMeta) {
      taggedHighlightCount++;
      highlightCountMap[hlMeta.key] = (highlightCountMap[hlMeta.key] || 0) + 1;
      if (evt.player_id) {
        highlightsByPlayer[evt.player_id] = (highlightsByPlayer[evt.player_id] || 0) + 1;
      }
    }
  });

  const typeCounts = DC_TYPES
    .map((meta) => {
      const count = typeCountMap[meta.key] || 0;
      const percent = taggedTypeCount > 0 ? Math.round((count / taggedTypeCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const highlightCounts = DC_HIGHLIGHTS
    .map((meta) => {
      const count = highlightCountMap[meta.key] || 0;
      const percent = taggedHighlightCount > 0 ? Math.round((count / taggedHighlightCount) * 100) : 0;
      return { ...meta, count, percent };
    })
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count);

  const getPlayerName = (pid) => {
    const p = squad.find((s) => String(s.id) === String(pid));
    return p ? p.name : 'Unknown';
  };

  const buildTopLeaders = (map) => {
    const ranked = Object.entries(map)
      .map(([pid, count]) => ({ id: pid, name: getPlayerName(pid), count }))
      .sort((a, b) => b.count - a.count);
    if (ranked.length === 0) return [];
    const top = ranked[0].count;
    return ranked.filter((p) => p.count === top);
  };

  return {
    totalEvents,
    totalTagged,
    taggedTypeCount,
    taggedHighlightCount,
    typeCounts,
    highlightCounts,
    tackleLeaders: buildTopLeaders(tacklesByPlayer),
    interceptionLeaders: buildTopLeaders(interceptionsByPlayer),
    lastDitchLeaders: buildTopLeaders(highlightsByPlayer)
  };
};
