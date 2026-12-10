import { useState, useMemo, useEffect, Fragment } from 'react';
import { Target, Award, Shield, Trophy, Activity, Flame, ArrowUpDown, ChevronUp, ChevronDown, Zap, Heart, X, TrendingUp, Crosshair, ShieldCheck, CheckSquare, Filter } from 'lucide-react';
import TopNav from '../components/TopNav';
import PitchShotMap from '../components/PitchShotMap';
import { calculateShotXG, classifyShotZone, hasShotCoordinates, isInsideBox, summarizeShots, ZONE_LABELS } from '../utils/shotAnalytics';
import { summarizeGoalDetails, summarizeConcededGoals } from '../utils/goalDetails';
import { summarizeSaveDetails } from '../utils/saveDetails';
import { summarizeDCDetails } from '../utils/dcDetails';
import {
  FEATURE_KEYS,
  isFeatureEnabled,
  getPerformanceWeights,
  getMinFinisherAttempts
} from '../utils/featureFlags';

export default function StatsView({
  matches,
  squad,
  teamInfo,
  allTeams,
  allClubs = [],
  currentUserProfile,
  onSelectTeam,
  onAddNewTeam,
  setCurrentView,
  goalEvents = [],
  attemptEvents = [],
  saveEvents = [],
  dcEvents = [],
  allSeasonsMatches = [],
  allSeasonsSquad = [],
  allSeasonsGoalEvents = [],
  allSeasonsAttemptEvents = [],
  allSeasonsSaveEvents = [],
  allSeasonsDCEvents = []
}) {
  // Feature switches (Admin configurable per team)
  const showMatchDynamics = isFeatureEnabled(teamInfo, FEATURE_KEYS.MATCH_DYNAMICS);
  const showEfficiencyRating = isFeatureEnabled(teamInfo, FEATURE_KEYS.EFFICIENCY_RATING);
  const showAttempts = isFeatureEnabled(teamInfo, FEATURE_KEYS.ATTEMPTS);
  const showShotPitchMap = showAttempts && isFeatureEnabled(teamInfo, FEATURE_KEYS.SHOT_PITCH_MAP);
  const showDC = isFeatureEnabled(teamInfo, FEATURE_KEYS.DEFENSIVE_CONTRIBUTIONS);
  const showPerformancePoints = isFeatureEnabled(teamInfo, FEATURE_KEYS.PERFORMANCE_POINTS);
  const showGoalDetails = isFeatureEnabled(teamInfo, FEATURE_KEYS.GOAL_DETAILS);
  const perfWeights = getPerformanceWeights(teamInfo);
  const minFinisherAttempts = getMinFinisherAttempts(teamInfo);

  // Season scope: 'CURRENT' (default to current season) | 'ALL_TIME' (across all seasons)
  const [seasonScope, setSeasonScope] = useState('CURRENT');

  // Unify squad, matches, and goalEvents when viewing All Time (All Seasons)
  // so players carried over across multiple season IDs aggregate into a single record
  const {
    activePoolMatches,
    activePoolSquad,
    activePoolGoalEvents,
    activePoolAttemptEvents,
    activePoolSaveEvents,
    activePoolDCEvents
  } = useMemo(() => {
    if (seasonScope !== 'ALL_TIME') {
      return {
        activePoolMatches: matches.filter((m) => m.status !== 'scheduled'),
        activePoolSquad: squad,
        activePoolGoalEvents: goalEvents,
        activePoolAttemptEvents: attemptEvents,
        activePoolSaveEvents: saveEvents,
        activePoolDCEvents: dcEvents
      };
    }

    const sourceSquad = allSeasonsSquad.length > 0 ? allSeasonsSquad : squad;
    const rawSourceMatches = allSeasonsMatches.length > 0 ? allSeasonsMatches : matches;
    const sourceMatches = rawSourceMatches.filter((m) => m.status !== 'scheduled');
    const sourceEvents = allSeasonsGoalEvents.length > 0 ? allSeasonsGoalEvents : goalEvents;
    const sourceAttempts = allSeasonsAttemptEvents.length > 0 ? allSeasonsAttemptEvents : attemptEvents;
    const sourceSaves = allSeasonsSaveEvents.length > 0 ? allSeasonsSaveEvents : saveEvents;
    const sourceDCs = allSeasonsDCEvents.length > 0 ? allSeasonsDCEvents : dcEvents;

    // Build canonical player map by normalized name, preferring current season's player record first
    const canonicalByName = new Map();
    const playerIdMap = new Map();
    const unifiedSquad = [];

    // Seed with current season's squad first so current player IDs/positions take precedence
    squad.forEach((p) => {
      const key = (p.name || '').trim().toLowerCase();
      if (!key) return;
      if (!canonicalByName.has(key)) {
        canonicalByName.set(key, p);
        unifiedSquad.push(p);
      }
      playerIdMap.set(p.id, canonicalByName.get(key).id);
    });

    sourceSquad.forEach((p) => {
      const key = (p.name || '').trim().toLowerCase();
      if (!key) {
        if (!playerIdMap.has(p.id)) {
          playerIdMap.set(p.id, p.id);
          unifiedSquad.push(p);
        }
        return;
      }
      if (!canonicalByName.has(key)) {
        canonicalByName.set(key, p);
        unifiedSquad.push(p);
      }
      playerIdMap.set(p.id, canonicalByName.get(key).id);
    });

    const remappedMatches = sourceMatches.map((m) => {
      if (!m.stats) return m;
      const remappedStats = {};
      Object.entries(m.stats).forEach(([pid, stat]) => {
        const canonicalId = playerIdMap.get(pid) || pid;
        if (!remappedStats[canonicalId]) {
          remappedStats[canonicalId] = { ...stat };
        } else {
          // Merge if two records in same match mapped to same canonical player
          const prev = remappedStats[canonicalId];
          remappedStats[canonicalId] = {
            ...prev,
            goals: (prev.goals || 0) + (stat.goals || 0),
            assists: (prev.assists || 0) + (stat.assists || 0),
            saves: (prev.saves || 0) + (stat.saves || 0),
            attempts: (prev.attempts || 0) + (stat.attempts || 0),
            defensive_contributions: (prev.defensive_contributions || 0) + (stat.defensive_contributions || 0),
            is_goalkeeper: prev.is_goalkeeper || stat.is_goalkeeper,
            is_potm: prev.is_potm || stat.is_potm,
            is_captain: prev.is_captain || stat.is_captain
          };
        }
      });
      return {
        ...m,
        stats: remappedStats
      };
    });

    const remappedEvents = sourceEvents.map((e) => ({
      ...e,
      scorer_id: e.scorer_id && playerIdMap.has(e.scorer_id) ? playerIdMap.get(e.scorer_id) : e.scorer_id,
      assister_id: e.assister_id && playerIdMap.has(e.assister_id) ? playerIdMap.get(e.assister_id) : e.assister_id
    }));

    const remappedAttempts = sourceAttempts.map((e) => ({
      ...e,
      player_id: e.player_id && playerIdMap.has(e.player_id) ? playerIdMap.get(e.player_id) : e.player_id
    }));

    const remappedSaves = sourceSaves.map((e) => ({
      ...e,
      player_id: e.player_id && playerIdMap.has(e.player_id) ? playerIdMap.get(e.player_id) : e.player_id
    }));

    const remappedDCs = sourceDCs.map((e) => ({
      ...e,
      player_id: e.player_id && playerIdMap.has(e.player_id) ? playerIdMap.get(e.player_id) : e.player_id
    }));

    return {
      activePoolMatches: remappedMatches,
      activePoolSquad: unifiedSquad,
      activePoolGoalEvents: remappedEvents,
      activePoolAttemptEvents: remappedAttempts,
      activePoolSaveEvents: remappedSaves,
      activePoolDCEvents: remappedDCs
    };
  }, [
    seasonScope,
    matches,
    squad,
    goalEvents,
    attemptEvents,
    saveEvents,
    dcEvents,
    allSeasonsMatches,
    allSeasonsSquad,
    allSeasonsGoalEvents,
    allSeasonsAttemptEvents,
    allSeasonsSaveEvents,
    allSeasonsDCEvents
  ]);

  // Sort state for squad breakdown table
  const [sortField, setSortField] = useState('ga'); // default sort by G+A
  const [sortDirection, setSortDirection] = useState('desc'); // default descending
  const [tableMode, setTableMode] = useState('totals'); // 'totals' | 'per_game'
  const [showAllSquadPlayers, setShowAllSquadPlayers] = useState(false); // hide 0-app players by default

  // Recent Form state (window: 3 or 5 games)
  const [formWindow, setFormWindow] = useState(3);
  const [formSortField, setFormSortField] = useState('ga');
  const [formSortDirection, setFormSortDirection] = useState('desc');
  const [isFormExpanded, setIsFormExpanded] = useState(false); // Collapsed to top 5 by default

  // State for expanded leaderboard modal
  const [activeStatsTab, setActiveStatsTab] = useState('overview'); // 'overview' | 'squad' | 'shots' | 'dynamics'
  const [shotFilterPlayer, setShotFilterPlayer] = useState('ALL');
  const [shotFilterResult, setShotFilterResult] = useState('ALL');
  const [shotFilterMatch, setShotFilterMatch] = useState('ALL');
  const [shotFilterPeriod, setShotFilterPeriod] = useState('ALL');
  const [shotFilterZone, setShotFilterZone] = useState('ALL');
  const [shotDisplayModeOverride, setShotDisplayModeOverride] = useState(null); // null (auto) | 'pins' | 'heatmap' | 'zones'
  const [shotLogSort, setShotLogSort] = useState('newest'); // 'newest' | 'highest_xg' | 'oldest'
  const [shotLogLimit, setShotLogLimit] = useState(20);
  const [selectedShot, setSelectedShot] = useState(null);
  const [expandedLeaderboard, setExpandedLeaderboard] = useState(null);

  // Competition, Tournament & Custom Match Selection filtering
  // "All Competitions" combines League & Cup only; Tournaments (and Friendlies) stay separate.
  const isMainCompetition = (m) => m.competition === 'League' || m.competition === 'Cup';
  const hasLeagueMatches = useMemo(
    () => activePoolMatches.some((m) => m.competition === 'League'),
    [activePoolMatches]
  );
  const mainCompetitionCount = useMemo(
    () => activePoolMatches.filter(isMainCompetition).length,
    [activePoolMatches]
  );
  const getDefaultCompetition = (pool) => {
    if (pool.some((m) => m.competition === 'League')) return 'League';
    if (pool.some(isMainCompetition)) return 'ALL';
    const firstComp = pool.find((m) => m.competition)?.competition;
    return firstComp || 'ALL';
  };
  const [selectedCompetition, setSelectedCompetition] = useState(() =>
    getDefaultCompetition(matches)
  );
  const [userChoseCompetition, setUserChoseCompetition] = useState(false);
  const [selectedTournament, setSelectedTournament] = useState('ALL');
  const [showMatchSelector, setShowMatchSelector] = useState(false);
  const [selectedMatchIds, setSelectedMatchIds] = useState(null); // null = all matches in pool selected

  useEffect(() => {
    setSeasonScope('CURRENT');
    setUserChoseCompetition(false);
    setSelectedCompetition(getDefaultCompetition(matches));
    setSelectedTournament('ALL');
    setSelectedMatchIds(null);
  }, [teamInfo?.id]);

  useEffect(() => {
    if (!userChoseCompetition) {
      setSelectedCompetition(getDefaultCompetition(activePoolMatches));
    }
  }, [hasLeagueMatches, mainCompetitionCount, activePoolMatches, userChoseCompetition]);

  const getMatchTournamentName = (m) => {
    if (m.competition !== 'Tournament' || !m.tournament) return '';
    return m.tournament.split('::')[0]?.trim() || '';
  };

  const getMatchTournamentRound = (m) => {
    if (m.competition !== 'Tournament' || !m.tournament) return '';
    return m.tournament.split('::')[1]?.trim() || '';
  };

  const availableCompetitions = useMemo(() => {
    const set = new Set();
    activePoolMatches.forEach((m) => {
      if (m.competition) set.add(m.competition);
    });
    const order = ['League', 'Cup', 'Tournament', 'Friendly'];
    const result = order.filter((c) => set.has(c));
    set.forEach((c) => {
      if (!result.includes(c)) result.push(c);
    });
    return result;
  }, [activePoolMatches]);

  const availableTournaments = useMemo(() => {
    const set = new Set();
    activePoolMatches.forEach((m) => {
      const tName = getMatchTournamentName(m);
      if (tName) set.add(tName);
    });
    return Array.from(set);
  }, [activePoolMatches]);

  const competitionFilteredMatches = useMemo(() => {
    return activePoolMatches.filter((m) => {
      if (selectedCompetition === 'ALL') {
        return isMainCompetition(m);
      }
      if (m.competition !== selectedCompetition) {
        return false;
      }
      if (selectedCompetition === 'Tournament' && selectedTournament !== 'ALL') {
        if (getMatchTournamentName(m) !== selectedTournament) return false;
      }
      return true;
    });
  }, [activePoolMatches, selectedCompetition, selectedTournament]);

  const sortedSelectorMatches = useMemo(() => {
    return [...competitionFilteredMatches].sort((a, b) => {
      const dateDiff = new Date(b.date) - new Date(a.date);
      if (dateDiff !== 0) return dateDiff;
      if (b.created_at && a.created_at) {
        return new Date(b.created_at) - new Date(a.created_at);
      }
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }, [competitionFilteredMatches]);

  const filteredMatches = useMemo(() => {
    if (selectedMatchIds === null) return competitionFilteredMatches;
    return competitionFilteredMatches.filter((m) => selectedMatchIds.has(m.id));
  }, [competitionFilteredMatches, selectedMatchIds]);

  const isMatchSelected = (matchId) => {
    return selectedMatchIds === null ? true : selectedMatchIds.has(matchId);
  };

  const toggleMatchSelection = (matchId) => {
    setSelectedMatchIds((prev) => {
      const next = prev === null
        ? new Set(competitionFilteredMatches.map((m) => m.id))
        : new Set(prev);
      if (next.has(matchId)) {
        next.delete(matchId);
      } else {
        next.add(matchId);
      }
      return next;
    });
  };

  const toggleTournamentSelection = (tName) => {
    const tourneyMatchIds = competitionFilteredMatches
      .filter((m) => getMatchTournamentName(m) === tName)
      .map((m) => m.id);
    if (tourneyMatchIds.length === 0) return;

    setSelectedMatchIds((prev) => {
      const next = prev === null
        ? new Set(competitionFilteredMatches.map((m) => m.id))
        : new Set(prev);
      const allSelected = tourneyMatchIds.every((id) => next.has(id));
      if (allSelected) {
        tourneyMatchIds.forEach((id) => next.delete(id));
      } else {
        tourneyMatchIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const isCustomMatchSelection = selectedMatchIds !== null && filteredMatches.length !== competitionFilteredMatches.length;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      // Default to ascending for text (name/position), descending for numerical stats
      setSortDirection(field === 'name' || field === 'position' ? 'asc' : 'desc');
    }
  };

  // Aggregate stats from all finished & active matches for the team
  const statsSummary = useMemo(() => {
    let played = 0;
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    let cleanSheets = 0;

    const playerAgg = {};
    activePoolSquad.forEach((p) => {
      playerAgg[p.id] = {
        id: p.id,
        name: p.name,
        position: p.position,
        appearances: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        attempts: 0,
        goalsInAttemptGames: 0,
        dc: 0,
        cleanSheets: 0,
        gkGoalsConceded: 0,
        gkAppearances: 0,
        gamesContributed: 0
      };
    });

    filteredMatches.forEach((m) => {
      played++;
      goalsFor += m.team_goals || 0;
      goalsAgainst += m.opponent_goals || 0;

      if (!m.hide_score) {
        if (m.opponent_goals === 0) cleanSheets++;
        if (m.team_goals > m.opponent_goals) wins++;
        else if (m.team_goals === m.opponent_goals) draws++;
        else losses++;
      }

      if (m.stats) {
        Object.keys(m.stats).forEach((pid) => {
          if (!playerAgg[pid]) {
            const pInfo = activePoolSquad.find((s) => s.id === pid);
            playerAgg[pid] = {
              id: pid,
              name: pInfo ? pInfo.name : 'Unknown Player',
              position: pInfo ? pInfo.position : 'FW',
              appearances: 0,
              goals: 0,
              assists: 0,
              saves: 0,
              attempts: 0,
              goalsInAttemptGames: 0,
              dc: 0,
              cleanSheets: 0,
              gkGoalsConceded: 0,
              gkAppearances: 0,
              outfieldAppearances: 0,
              outfieldCleanSheets: 0,
              outfieldGoalsConceded: 0,
              gamesContributed: 0
            };
          }
          const pStat = m.stats[pid];
          const pAttempts = pStat.attempts || 0;
          playerAgg[pid].appearances += 1;
          playerAgg[pid].goals += pStat.goals || 0;
          playerAgg[pid].assists += pStat.assists || 0;
          playerAgg[pid].saves += pStat.saves || 0;
          playerAgg[pid].attempts += pAttempts;
          playerAgg[pid].dc += pStat.defensive_contributions || 0;

          // Only count goals in matches where attempts were recorded for this player
          if (pAttempts > 0) {
            playerAgg[pid].goalsInAttemptGames = (playerAgg[pid].goalsInAttemptGames || 0) + Math.min(pStat.goals || 0, pAttempts);
          }

          if ((pStat.goals || 0) > 0 || (pStat.assists || 0) > 0) {
            playerAgg[pid].gamesContributed += 1;
          }

          if (pStat.is_goalkeeper) {
            playerAgg[pid].gkAppearances += 1;
            if (!m.hide_score) {
              playerAgg[pid].gkGoalsConceded += m.opponent_goals || 0;
              if (m.opponent_goals === 0) {
                playerAgg[pid].cleanSheets += 1;
              }
            }
          } else if (!m.hide_score) {
            playerAgg[pid].outfieldAppearances = (playerAgg[pid].outfieldAppearances || 0) + 1;
            playerAgg[pid].outfieldGoalsConceded = (playerAgg[pid].outfieldGoalsConceded || 0) + (m.opponent_goals || 0);
            if (m.opponent_goals === 0) {
              playerAgg[pid].outfieldCleanSheets = (playerAgg[pid].outfieldCleanSheets || 0) + 1;
            }
          }
        });
      }
    });

    const filteredMatchIdSet = new Set(filteredMatches.map((m) => String(m.id)));
    const matchVariantByMatchId = new Map(
      filteredMatches.map((m) => [String(m.id), m.match_variant || '7-a-side'])
    );
    const attemptsByPlayer = {};
    activePoolAttemptEvents.forEach((evt) => {
      if (!filteredMatchIdSet.has(String(evt.match_id))) return;
      const pid = String(evt.player_id || '');
      if (!pid) return;
      if (!attemptsByPlayer[pid]) attemptsByPlayer[pid] = [];
      attemptsByPlayer[pid].push(evt);
    });

    const playerList = Object.values(playerAgg).map((p) => {
      const pShotSummary = summarizeShots(attemptsByPlayer[String(p.id)] || [], matchVariantByMatchId);
      const gPerGame = p.appearances > 0 ? p.goals / p.appearances : 0;
      const aPerGame = p.appearances > 0 ? p.assists / p.appearances : 0;
      const gaPerGame = p.appearances > 0 ? (p.goals + p.assists) / p.appearances : 0;
      const savesPerGame = p.appearances > 0 ? p.saves / p.appearances : 0;
      const gkShotsFaced = p.saves + (p.gkGoalsConceded || 0);
      const savePct = (p.gkAppearances > 0 || p.saves > 0) && gkShotsFaced > 0
        ? Math.round((p.saves / gkShotsFaced) * 100)
        : null;
      const attemptsPerGame = p.appearances > 0 ? p.attempts / p.appearances : 0;
      const dcPerGame = p.appearances > 0 ? p.dc / p.appearances : 0;
      const gkGAPerGame = p.gkAppearances > 0 ? (p.gkGoalsConceded || 0) / p.gkAppearances : null;
      const outfieldGAPerGame = (p.outfieldAppearances || 0) > 0
        ? (p.outfieldGoalsConceded || 0) / p.outfieldAppearances
        : null;
      const consistencyRate = p.appearances > 0 ? Math.round((p.gamesContributed / p.appearances) * 100) : 0;
      const conversionRate = (p.attempts > 0 && p.goalsInAttemptGames) ? Math.round(((p.goalsInAttemptGames || 0) / p.attempts) * 100) : 0;
      const performancePoints = Number((
        (p.goals * perfWeights.goal) +
        (p.assists * perfWeights.assist) +
        (p.cleanSheets * perfWeights.cleanSheet) +
        (p.saves * perfWeights.save) +
        (p.dc * perfWeights.defcon)
      ).toFixed(1));
      const pointsPerGame = p.appearances > 0 ? Number((performancePoints / p.appearances).toFixed(2)) : 0;
      return {
        ...p,
        gPerGame,
        aPerGame,
        gaPerGame,
        savesPerGame,
        savePct,
        gkGAPerGame,
        outfieldGAPerGame,
        attemptsPerGame,
        dcPerGame,
        consistencyRate,
        conversionRate,
        performancePoints,
        pointsPerGame,
        shotAccuracyPct: pShotSummary.total > 0 ? pShotSummary.accuracyPct : null,
        shotOnTarget: pShotSummary.onTarget,
        shotEventTotal: pShotSummary.total,
        shotInsideBoxPct: pShotSummary.insideBoxPct,
        shotMappedCount: pShotSummary.mappedCount,
        totalXG: pShotSummary.totalXG,
        xgPerShot: pShotSummary.xgPerShot,
        xgDiff: pShotSummary.xgDiff
      };
    });

    const fullScorers = [...playerList].sort((a, b) => b.goals - a.goals || b.appearances - a.appearances);
    const topScorers = fullScorers.slice(0, 3);

    const fullAssists = [...playerList].sort((a, b) => b.assists - a.assists || b.appearances - a.appearances);
    const topAssists = fullAssists.slice(0, 3);

    const fullSaves = [...playerList].sort((a, b) => b.saves - a.saves || b.appearances - a.appearances);
    const topSaves = fullSaves.slice(0, 3);

    const fullAttempts = [...playerList].sort((a, b) => b.attempts - a.attempts || b.appearances - a.appearances);
    const topAttempts = fullAttempts.slice(0, 3);

    const fullDC = [...playerList].sort((a, b) => b.dc - a.dc || b.appearances - a.appearances);
    const topDC = fullDC.slice(0, 3);

    const fullCleanSheets = [...playerList].sort((a, b) => b.cleanSheets - a.cleanSheets || b.appearances - a.appearances);
    const topCleanSheets = fullCleanSheets.slice(0, 3);

    const fullInvolvements = [...playerList].sort((a, b) => (b.goals + b.assists) - (a.goals + a.assists) || b.appearances - a.appearances);
    const topInvolvements = fullInvolvements.slice(0, 3);

    const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;

    return {
      played,
      wins,
      draws,
      losses,
      goalsFor,
      goalsAgainst,
      goalDiff: goalsFor - goalsAgainst,
      cleanSheets,
      winRate,
      playerList,
      topScorers,
      topAssists,
      topSaves,
      topAttempts,
      topDC,
      topCleanSheets,
      topInvolvements,
      fullScorers,
      fullAssists,
      fullSaves,
      fullAttempts,
      fullDC,
      fullCleanSheets,
      fullInvolvements
    };
  }, [filteredMatches, activePoolSquad, activePoolAttemptEvents, perfWeights]);

  const { filteredShots, shotSummary, zoneBarSummary, hasPeriodData, sortedShotLog } = useMemo(() => {
    const matchIdSet = new Set(filteredMatches.map((m) => String(m.id)));
    const matchById = new Map(filteredMatches.map((m) => [String(m.id), m]));
    const playerById = new Map(activePoolSquad.map((p) => [String(p.id), p]));
    const matchVariantByMatchId = new Map(
      filteredMatches.map((m) => [String(m.id), m.match_variant || '7-a-side'])
    );
    const pool = activePoolAttemptEvents.filter((e) => matchIdSet.has(String(e.match_id)));
    const periodAvailable = pool.some((e) => Boolean(e.period));

    const preZoneFiltered = pool.filter((evt) => {
      if (shotFilterPlayer !== 'ALL' && String(evt.player_id) !== String(shotFilterPlayer)) return false;
      if (shotFilterMatch !== 'ALL' && String(evt.match_id) !== String(shotFilterMatch)) return false;
      if (shotFilterResult === 'on_target') {
        if (evt.result !== 'scored' && evt.result !== 'saved') return false;
      } else if (shotFilterResult !== 'ALL' && evt.result !== shotFilterResult) {
        return false;
      }
      if (shotFilterPeriod !== 'ALL') {
        if (shotFilterPeriod === 'ET') {
          if (evt.period !== 'ET1' && evt.period !== 'ET2') return false;
        } else if (evt.period !== shotFilterPeriod) {
          return false;
        }
      }
      return true;
    });

    const filtered = preZoneFiltered
      .filter((evt) => {
        if (shotFilterZone !== 'ALL') {
          const zKey = hasShotCoordinates(evt) ? classifyShotZone(evt.pitch_x, evt.pitch_y) : null;
          if (zKey !== shotFilterZone) return false;
        }
        return true;
      })
      .map((evt) => {
        const variant = matchVariantByMatchId.get(String(evt.match_id)) || '7-a-side';
        const match = matchById.get(String(evt.match_id));
        const shooter = playerById.get(String(evt.player_id));
        const mapped = hasShotCoordinates(evt);
        let matchDateLabel = '';
        if (match?.date) {
          const md = new Date(match.date);
          if (!Number.isNaN(md.getTime())) {
            matchDateLabel = md.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
          }
        }
        let shotTimeLabel = '';
        if (evt.created_at) {
          const st = new Date(evt.created_at);
          if (!Number.isNaN(st.getTime())) {
            shotTimeLabel = st.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          }
        }
        return {
          ...evt,
          mapped,
          zoneKey: mapped ? classifyShotZone(evt.pitch_x, evt.pitch_y) : null,
          xg: mapped ? calculateShotXG(evt.pitch_x, evt.pitch_y, variant) : null,
          playerName: shooter?.name || 'Unknown Player',
          matchOpponent: match?.opponent || 'Opponent',
          matchDate: match?.date || '',
          matchDateLabel,
          shotTimeLabel
        };
      });

    const sorted = [...filtered].sort((a, b) => {
      if (shotLogSort === 'highest_xg') {
        const xgA = typeof a.xg === 'number' ? a.xg : -1;
        const xgB = typeof b.xg === 'number' ? b.xg : -1;
        if (xgB !== xgA) return xgB - xgA;
      }
      const timeA = String(a.created_at || a.matchDate || '');
      const timeB = String(b.created_at || b.matchDate || '');
      return shotLogSort === 'oldest' ? timeA.localeCompare(timeB) : timeB.localeCompare(timeA);
    });

    return {
      filteredShots: filtered,
      shotSummary: summarizeShots(filtered, matchVariantByMatchId),
      zoneBarSummary: summarizeShots(preZoneFiltered, matchVariantByMatchId),
      hasPeriodData: periodAvailable,
      sortedShotLog: sorted
    };
  }, [
    filteredMatches,
    activePoolSquad,
    activePoolAttemptEvents,
    shotFilterPlayer,
    shotFilterMatch,
    shotFilterResult,
    shotFilterPeriod,
    shotFilterZone,
    shotLogSort
  ]);

  const effectiveShotDisplayMode =
    shotDisplayModeOverride || (shotSummary.mappedCount > 30 ? 'heatmap' : 'pins');
  const visibleShotLog = sortedShotLog.slice(0, shotLogLimit);
  const hasActiveShotFilters =
    shotFilterPlayer !== 'ALL' ||
    shotFilterResult !== 'ALL' ||
    shotFilterMatch !== 'ALL' ||
    shotFilterPeriod !== 'ALL' ||
    shotFilterZone !== 'ALL';

  const { topCombinations, fullCombinations } = useMemo(() => {
    const combos = {};
    const filteredMatchIds = new Set(filteredMatches.map((m) => m.id));

    activePoolGoalEvents
      .filter((e) => filteredMatchIds.has(e.match_id))
      .forEach((e) => {
        if (!e.scorer_id || !e.assister_id) return;
        const key = [e.scorer_id, e.assister_id].sort().join('__');
        if (!combos[key]) {
          combos[key] = { scorer_id: e.scorer_id, assister_id: e.assister_id, count: 0 };
        }
        combos[key].count += 1;
      });

    const full = Object.values(combos)
      .sort((a, b) => b.count - a.count)
      .map((c) => {
        const scorer = activePoolSquad.find((p) => p.id === c.scorer_id);
        const assister = activePoolSquad.find((p) => p.id === c.assister_id);
        return {
          scorerName: scorer ? scorer.name : 'Unknown',
          assisterName: assister ? assister.name : 'Unknown',
          count: c.count
        };
      });

    return { fullCombinations: full, topCombinations: full.slice(0, 5) };
  }, [activePoolGoalEvents, filteredMatches, activePoolSquad]);

  // Sort player list dynamically based on sortField, sortDirection, and tableMode
  const sortedPlayers = useMemo(() => {
    return [...statsSummary.playerList].sort((a, b) => {
      let valA, valB;
      switch (sortField) {
        case 'name':
          valA = a.name.toLowerCase();
          valB = b.name.toLowerCase();
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'position':
          valA = a.position;
          valB = b.position;
          return sortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'appearances':
          valA = a.appearances;
          valB = b.appearances;
          break;
        case 'goals':
          valA = tableMode === 'per_game' ? a.gPerGame : a.goals;
          valB = tableMode === 'per_game' ? b.gPerGame : b.goals;
          break;
        case 'assists':
          valA = tableMode === 'per_game' ? a.aPerGame : a.assists;
          valB = tableMode === 'per_game' ? b.aPerGame : b.assists;
          break;
        case 'saves':
          valA = tableMode === 'per_game' ? a.savesPerGame : a.saves;
          valB = tableMode === 'per_game' ? b.savesPerGame : b.saves;
          break;
        case 'savePct':
          valA = a.savePct ?? -1;
          valB = b.savePct ?? -1;
          break;
        case 'attempts':
          valA = tableMode === 'per_game' ? a.attemptsPerGame : a.attempts;
          valB = tableMode === 'per_game' ? b.attemptsPerGame : b.attempts;
          break;
        case 'conversion':
          valA = a.conversionRate;
          valB = b.conversionRate;
          if (valA !== valB) {
            return sortDirection === 'asc' ? valA - valB : valB - valA;
          }
          valA = a.goals;
          valB = b.goals;
          break;
        case 'accuracy':
          valA = a.shotAccuracyPct ?? -1;
          valB = b.shotAccuracyPct ?? -1;
          break;
        case 'boxPct':
          valA = a.shotInsideBoxPct ?? -1;
          valB = b.shotInsideBoxPct ?? -1;
          break;
        case 'xg':
          valA = a.totalXG ?? -1;
          valB = b.totalXG ?? -1;
          break;
        case 'xgDiff':
          valA = a.xgDiff ?? -999;
          valB = b.xgDiff ?? -999;
          break;
        case 'points':
          valA = tableMode === 'per_game' ? a.pointsPerGame : a.performancePoints;
          valB = tableMode === 'per_game' ? b.pointsPerGame : b.performancePoints;
          break;
        case 'dc':
          valA = tableMode === 'per_game' ? a.dcPerGame : a.dc;
          valB = tableMode === 'per_game' ? b.dcPerGame : b.dc;
          break;
        case 'cleanSheets':
          valA = a.cleanSheets;
          valB = b.cleanSheets;
          break;
        case 'efficiency':
          valA = a.consistencyRate;
          valB = b.consistencyRate;
          if (valA !== valB) {
            return sortDirection === 'asc' ? valA - valB : valB - valA;
          }
          if (a.gamesContributed !== b.gamesContributed) {
            return sortDirection === 'asc' ? a.gamesContributed - b.gamesContributed : b.gamesContributed - a.gamesContributed;
          }
          const gaA = a.goals + a.assists;
          const gaB = b.goals + b.assists;
          if (gaA !== gaB) {
            return sortDirection === 'asc' ? gaA - gaB : gaB - gaA;
          }
          break;
        case 'ga':
        default:
          valA = tableMode === 'per_game' ? a.gaPerGame : a.goals + a.assists;
          valB = tableMode === 'per_game' ? b.gaPerGame : b.goals + b.assists;
          break;
      }
      if (valA !== valB) {
        return sortDirection === 'asc' ? valA - valB : valB - valA;
      }
      // Secondary sort tiebreaker by name
      return a.name.localeCompare(b.name);
    });
  }, [statsSummary.playerList, sortField, sortDirection, tableMode]);

  const activeSquadPlayers = useMemo(() => {
    return sortedPlayers.filter((p) => p.appearances > 0);
  }, [sortedPlayers]);

  const zeroAppsCount = sortedPlayers.length - activeSquadPlayers.length;
  const displayedSquadPlayers = showAllSquadPlayers ? sortedPlayers : activeSquadPlayers;

  const renderSortIndicator = (field) => {
    if (sortField !== field) {
      return <ArrowUpDown size={12} style={{ opacity: 0.35, marginLeft: '0.2rem' }} />;
    }
    return sortDirection === 'asc' ? (
      <ChevronUp size={14} style={{ color: 'var(--color-primary-dark)', marginLeft: '0.2rem' }} />
    ) : (
      <ChevronDown size={14} style={{ color: 'var(--color-primary-dark)', marginLeft: '0.2rem' }} />
    );
  };

  // ==========================================
  // Scoring Milestones & In-Game Dynamics
  // ==========================================
  const milestones = useMemo(() => {
    const hatTricksMap = {};
    const bracesMap = {};
    let maxSingleGameGoals = 0;
    let singleGamePerformances = [];

    filteredMatches.forEach((m) => {
      if (!m.stats) return;
      Object.entries(m.stats).forEach(([pid, stat]) => {
        const g = stat.goals || 0;
        if (g >= 3) {
          hatTricksMap[pid] = (hatTricksMap[pid] || 0) + 1;
        } else if (g === 2) {
          bracesMap[pid] = (bracesMap[pid] || 0) + 1;
        }
        if (g > maxSingleGameGoals) {
          maxSingleGameGoals = g;
          singleGamePerformances = [{
            playerId: pid,
            opponent: m.opponent || 'Opponent',
            date: m.date
          }];
        } else if (g > 0 && g === maxSingleGameGoals) {
          singleGamePerformances.push({
            playerId: pid,
            opponent: m.opponent || 'Opponent',
            date: m.date
          });
        }
      });
    });

    const hatTrickPlayers = Object.entries(hatTricksMap)
      .map(([pid, count]) => {
        const p = activePoolSquad.find((s) => s.id === pid);
        return { id: pid, name: p ? p.name : 'Unknown', count };
      })
      .sort((a, b) => b.count - a.count);

    const bracePlayers = Object.entries(bracesMap)
      .map(([pid, count]) => {
        const p = activePoolSquad.find((s) => s.id === pid);
        return { id: pid, name: p ? p.name : 'Unknown', count };
      })
      .sort((a, b) => b.count - a.count);

    const totalHatTricks = Object.values(hatTricksMap).reduce((acc, c) => acc + c, 0);
    const totalBraces = Object.values(bracesMap).reduce((acc, c) => acc + c, 0);

    const recordPerformances = singleGamePerformances.map((perf) => {
      const p = activePoolSquad.find((s) => s.id === perf.playerId);
      return {
        playerName: p ? p.name : 'Unknown',
        opponent: perf.opponent,
        date: perf.date
      };
    });

    return {
      totalHatTricks,
      totalBraces,
      hatTrickPlayers,
      bracePlayers,
      maxSingleGameGoals,
      recordPerformances
    };
  }, [filteredMatches, activePoolSquad]);

  const goalDynamics = useMemo(() => {
    const matchIds = new Set(filteredMatches.map((m) => m.id));
    const relevantEvents = activePoolGoalEvents.filter((e) => matchIds.has(e.match_id));

    const eventsByMatch = {};
    relevantEvents.forEach((e) => {
      if (!eventsByMatch[e.match_id]) eventsByMatch[e.match_id] = [];
      eventsByMatch[e.match_id].push(e);
    });

    let scoredFirstMatches = 0;
    let scoredFirstWins = 0;
    let scoredFirstDraws = 0;
    let scoredFirstLosses = 0;
    let concededFirstMatches = 0;
    let comebackWins = 0;
    let comebackDraws = 0;
    const openingScorers = {};
    const soloScorers = {};
    const distributorSets = {};
    const firstHalfScorers = {};
    const secondHalfScorers = {};

    let totalTeamGoalsWithEvents = 0;
    let assistedGoalsCount = 0;

    // Period-tracked matches (matches where at least one goal or shot event has period '2H', 'ET1', or 'ET2')
    const relevantAttempts = activePoolAttemptEvents.filter((e) => matchIds.has(e.match_id));
    const attemptsByMatch = {};
    relevantAttempts.forEach((e) => {
      if (!attemptsByMatch[e.match_id]) attemptsByMatch[e.match_id] = [];
      attemptsByMatch[e.match_id].push(e);
    });

    const periodTrackedMatchIds = new Set();
    filteredMatches.forEach((m) => {
      if (m.hide_score) return;
      const gEvts = eventsByMatch[m.id] || [];
      const aEvts = attemptsByMatch[m.id] || [];
      const hasSecondHalfOrET =
        gEvts.some((e) => e.period === '2H' || e.period === 'ET1' || e.period === 'ET2') ||
        aEvts.some((e) => e.period === '2H' || e.period === 'ET1' || e.period === 'ET2');
      if (hasSecondHalfOrET) {
        periodTrackedMatchIds.add(m.id);
      }
    });

    const htMatrix = {
      leading: { played: 0, wins: 0, draws: 0, losses: 0 },
      drawing: { played: 0, wins: 0, draws: 0, losses: 0 },
      trailing: { played: 0, wins: 0, draws: 0, losses: 0 }
    };
    let firstHalfGF = 0;
    let firstHalfGA = 0;
    let secondHalfGF = 0;
    let secondHalfGA = 0;
    let extraTimeGF = 0;
    let extraTimeGA = 0;

    Object.entries(eventsByMatch).forEach(([mId, evts]) => {
      const match = filteredMatches.find((m) => m.id === mId);
      if (!match || match.hide_score) return;

      const sortedEvts = [...evts].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));

      const firstGoal = sortedEvts[0];
      if (firstGoal) {
        const isTeam = firstGoal.scorer_id !== 'OPPONENT';
        if (isTeam) {
          scoredFirstMatches++;
          if (match.team_goals > match.opponent_goals) scoredFirstWins++;
          else if (match.team_goals === match.opponent_goals) scoredFirstDraws++;
          else scoredFirstLosses++;

          if (firstGoal.scorer_id && firstGoal.scorer_id !== 'UNASSIGNED') {
            openingScorers[firstGoal.scorer_id] = (openingScorers[firstGoal.scorer_id] || 0) + 1;
          }
        } else {
          concededFirstMatches++;
          if (match.team_goals > match.opponent_goals) comebackWins++;
          else if (match.team_goals === match.opponent_goals) comebackDraws++;
        }
      }

      const isPeriodTracked = periodTrackedMatchIds.has(mId);
      let m1HGF = 0;
      let m1HGA = 0;

      sortedEvts.forEach((e) => {
        const isTeam = e.scorer_id !== 'OPPONENT';
        const period = e.period || '1H';

        if (isPeriodTracked) {
          if (period === '1H') {
            if (isTeam) {
              m1HGF++;
              firstHalfGF++;
              if (e.scorer_id && e.scorer_id !== 'UNASSIGNED') {
                firstHalfScorers[e.scorer_id] = (firstHalfScorers[e.scorer_id] || 0) + 1;
              }
            } else {
              m1HGA++;
              firstHalfGA++;
            }
          } else if (period === '2H') {
            if (isTeam) {
              secondHalfGF++;
              if (e.scorer_id && e.scorer_id !== 'UNASSIGNED') {
                secondHalfScorers[e.scorer_id] = (secondHalfScorers[e.scorer_id] || 0) + 1;
              }
            } else {
              secondHalfGA++;
            }
          } else {
            if (isTeam) extraTimeGF++;
            else extraTimeGA++;
          }
        }

        if (isTeam) {
          totalTeamGoalsWithEvents++;
          if (e.assister_id) {
            assistedGoalsCount++;
            if (e.scorer_id && e.scorer_id !== 'UNASSIGNED') {
              if (!distributorSets[e.assister_id]) distributorSets[e.assister_id] = new Set();
              distributorSets[e.assister_id].add(e.scorer_id);
            }
          } else {
            // Solo / unassisted goal
            if (e.scorer_id && e.scorer_id !== 'UNASSIGNED') {
              soloScorers[e.scorer_id] = (soloScorers[e.scorer_id] || 0) + 1;
            }
          }
        }
      });

      if (isPeriodTracked) {
        const bucket = m1HGF > m1HGA ? htMatrix.leading : m1HGF < m1HGA ? htMatrix.trailing : htMatrix.drawing;
        bucket.played++;
        if (match.team_goals > match.opponent_goals) bucket.wins++;
        else if (match.team_goals === match.opponent_goals) bucket.draws++;
        else bucket.losses++;
      }
    });

    // Also include 0-0 period-tracked matches that had 2H shots but no goal events
    periodTrackedMatchIds.forEach((mId) => {
      if (eventsByMatch[mId]) return;
      const match = filteredMatches.find((m) => m.id === mId);
      if (!match || match.hide_score) return;
      htMatrix.drawing.played++;
      if (match.team_goals > match.opponent_goals) htMatrix.drawing.wins++;
      else if (match.team_goals === match.opponent_goals) htMatrix.drawing.draws++;
      else htMatrix.drawing.losses++;
    });

    const periodTrackedMatches = periodTrackedMatchIds.size;
    htMatrix.leading.winRate = htMatrix.leading.played > 0 ? Math.round((htMatrix.leading.wins / htMatrix.leading.played) * 100) : 0;
    htMatrix.drawing.winRate = htMatrix.drawing.played > 0 ? Math.round((htMatrix.drawing.wins / htMatrix.drawing.played) * 100) : 0;
    htMatrix.trailing.rescueRate = htMatrix.trailing.played > 0 ? Math.round(((htMatrix.trailing.wins + htMatrix.trailing.draws) / htMatrix.trailing.played) * 100) : 0;

    // 1st Half vs 2nd Half Shot/xG Splits (scoped to period-tracked matches)
    const matchVariantById = new Map(filteredMatches.map((m) => [String(m.id), m.match_variant || '7-a-side']));
    const periodAttempts1H = [];
    const periodAttempts2H = [];
    const longRangeGoals = {};

    relevantAttempts.forEach((evt) => {
      if (periodTrackedMatchIds.has(evt.match_id)) {
        const p = evt.period || '1H';
        if (p === '1H') periodAttempts1H.push(evt);
        else if (p === '2H') periodAttempts2H.push(evt);
      }
      if (evt.outcome === 'goal' && evt.player_id && hasShotCoordinates(evt) && !isInsideBox(evt.pitch_x, evt.pitch_y)) {
        longRangeGoals[evt.player_id] = (longRangeGoals[evt.player_id] || 0) + 1;
      }
    });

    const shots1H = summarizeShots(periodAttempts1H, matchVariantById);
    const shots2H = summarizeShots(periodAttempts2H, matchVariantById);

    // Chronological Streaks & Momentum
    const chronoMatches = [...filteredMatches]
      .filter((m) => !m.hide_score && m.team_goals !== undefined && m.opponent_goals !== undefined)
      .sort((a, b) => {
        const d = new Date(a.date) - new Date(b.date);
        if (d !== 0) return d;
        if (a.created_at && b.created_at) return new Date(a.created_at) - new Date(b.created_at);
        return String(a.id).localeCompare(String(b.id));
      });

    let curUnbeaten = 0; let bestUnbeaten = 0;
    let curWins = 0; let bestWins = 0;
    let curScoring = 0; let bestScoring = 0;
    let curCleanSheets = 0; let bestCleanSheets = 0;

    chronoMatches.forEach((m) => {
      const won = m.team_goals > m.opponent_goals;
      const drew = m.team_goals === m.opponent_goals;
      const scored = (m.team_goals || 0) > 0;
      const cs = (m.opponent_goals || 0) === 0;

      curUnbeaten = (won || drew) ? curUnbeaten + 1 : 0;
      if (curUnbeaten > bestUnbeaten) bestUnbeaten = curUnbeaten;

      curWins = won ? curWins + 1 : 0;
      if (curWins > bestWins) bestWins = curWins;

      curScoring = scored ? curScoring + 1 : 0;
      if (curScoring > bestScoring) bestScoring = curScoring;

      curCleanSheets = cs ? curCleanSheets + 1 : 0;
      if (curCleanSheets > bestCleanSheets) bestCleanSheets = curCleanSheets;
    });

    const streaks = {
      matchesCount: chronoMatches.length,
      currentUnbeaten: curUnbeaten,
      bestUnbeaten,
      currentWins: curWins,
      bestWins,
      currentScoring: curScoring,
      bestScoring,
      currentCleanSheets: curCleanSheets,
      bestCleanSheets
    };

    const leadsDropped = scoredFirstDraws + scoredFirstLosses;

    const scoredFirstWinRate = scoredFirstMatches > 0
      ? Math.round((scoredFirstWins / scoredFirstMatches) * 100)
      : 0;

    const assistedPercent = totalTeamGoalsWithEvents > 0
      ? Math.round((assistedGoalsCount / totalTeamGoalsWithEvents) * 100)
      : 0;

    const topIcebreakers = Object.entries(openingScorers)
      .map(([pid, count]) => {
        const p = activePoolSquad.find((s) => s.id === pid);
        return { id: pid, name: p ? p.name : 'Unknown', count };
      })
      .sort((a, b) => b.count - a.count);
    const topIcebreakerCount = topIcebreakers.length > 0 ? topIcebreakers[0].count : 0;
    const icebreakerLeaders = topIcebreakers.filter((p) => p.count === topIcebreakerCount);

    const topSoloScorers = Object.entries(soloScorers)
      .map(([pid, count]) => {
        const p = activePoolSquad.find((s) => s.id === pid);
        return { id: pid, name: p ? p.name : 'Unknown', count };
      })
      .sort((a, b) => b.count - a.count);
    const topSoloCount = topSoloScorers.length > 0 ? topSoloScorers[0].count : 0;
    const soloLeaders = topSoloScorers.filter((p) => p.count === topSoloCount);

    const topDistributors = Object.entries(distributorSets)
      .map(([pid, set]) => {
        const p = activePoolSquad.find((s) => s.id === pid);
        return { id: pid, name: p ? p.name : 'Unknown', count: set.size };
      })
      .sort((a, b) => b.count - a.count);
    const topDistCount = topDistributors.length > 0 ? topDistributors[0].count : 0;
    const distributorLeaders = topDistributors.filter((p) => p.count === topDistCount);

    // Efficiency / Consistency leader ("Ever-Reliable")
    // Include all players who share the top consistency rate!
    const minApps = Math.min(2, Math.max(1, filteredMatches.length));
    const eligibleReliable = statsSummary.playerList
      .filter((p) => p.appearances >= minApps && p.gamesContributed > 0)
      .sort((a, b) => b.consistencyRate - a.consistencyRate || b.gamesContributed - a.gamesContributed || (b.goals + b.assists) - (a.goals + a.assists));

    const reliablePool = eligibleReliable.length > 0
      ? eligibleReliable
      : statsSummary.playerList.filter((p) => p.gamesContributed > 0).sort((a, b) => b.consistencyRate - a.consistencyRate || (b.goals + b.assists) - (a.goals + a.assists));

    const topConsistencyRate = reliablePool.length > 0 ? reliablePool[0].consistencyRate : 0;
    const reliableLeaders = reliablePool.filter((p) => p.consistencyRate === topConsistencyRate);

    // Clinical Finisher (Top Conversion % with minimum attempts threshold)
    // Only counts goals in matches where the player had attempts recorded
    const qualifiedFinishers = statsSummary.playerList
      .filter((p) => p.attempts >= minFinisherAttempts && p.goalsInAttemptGames > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.goalsInAttemptGames - a.goalsInAttemptGames || a.attempts - b.attempts);

    const anyScoredFinishers = statsSummary.playerList
      .filter((p) => p.attempts > 0 && p.goalsInAttemptGames > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.goalsInAttemptGames - a.goalsInAttemptGames || a.attempts - b.attempts);

    const attemptFinishers = statsSummary.playerList
      .filter((p) => p.attempts >= minFinisherAttempts)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.attempts - a.attempts);

    const anyAttemptFinishers = statsSummary.playerList
      .filter((p) => p.attempts > 0)
      .sort((a, b) => b.conversionRate - a.conversionRate || b.attempts - a.attempts);

    const eligibleFinishers = qualifiedFinishers.length > 0
      ? qualifiedFinishers
      : (anyScoredFinishers.length > 0
        ? anyScoredFinishers
        : (attemptFinishers.length > 0 ? attemptFinishers : anyAttemptFinishers));

    const topConversion = eligibleFinishers.length > 0 ? eligibleFinishers[0].conversionRate : 0;
    const finisherLeaders = eligibleFinishers.filter((p) => p.conversionRate === topConversion);

    // Most Influential / Impact Leader (Top Performance Points)
    const eligibleImpact = [...statsSummary.playerList]
      .filter((p) => p.performancePoints > 0)
      .sort((a, b) => b.performancePoints - a.performancePoints || b.appearances - a.appearances);

    const topPoints = eligibleImpact.length > 0 ? eligibleImpact[0].performancePoints : 0;
    const impactLeaders = eligibleImpact.filter((p) => p.performancePoints === topPoints);

    // Fast Starter (1st Half Goals) & Strong Finisher (2nd Half Goals)
    const mapScorerLeaders = (countsObj) => {
      const sorted = Object.entries(countsObj)
        .map(([pid, count]) => {
          const p = activePoolSquad.find((s) => s.id === pid);
          return { id: pid, name: p ? p.name : 'Unknown', count };
        })
        .sort((a, b) => b.count - a.count);
      const top = sorted.length > 0 ? sorted[0].count : 0;
      return sorted.filter((p) => p.count === top);
    };

    const fastStarterLeaders = mapScorerLeaders(firstHalfScorers);
    const strongFinisherLeaders = mapScorerLeaders(secondHalfScorers);
    const longRangeLeaders = mapScorerLeaders(longRangeGoals);

    // xG & Shot Callouts
    const eligibleXGThreat = [...statsSummary.playerList]
      .filter((p) => p.shotMappedCount > 0 && p.totalXG > 0)
      .sort((a, b) => b.totalXG - a.totalXG || b.shotMappedCount - a.shotMappedCount);
    const topXG = eligibleXGThreat.length > 0 ? eligibleXGThreat[0].totalXG : 0;
    const xgThreatLeaders = eligibleXGThreat.filter((p) => p.totalXG === topXG);

    const eligibleXGOver = [...statsSummary.playerList]
      .filter((p) => p.shotMappedCount > 0 && p.xgDiff > 0)
      .sort((a, b) => b.xgDiff - a.xgDiff || b.goals - a.goals);
    const topXGDiff = eligibleXGOver.length > 0 ? eligibleXGOver[0].xgDiff : 0;
    const xgOverPerformerLeaders = eligibleXGOver.filter((p) => p.xgDiff === topXGDiff);

    const goalDetails = summarizeGoalDetails(
      relevantEvents.filter((e) => e.scorer_id !== 'OPPONENT'),
      activePoolSquad
    );
    const concededDetails = summarizeConcededGoals(
      relevantEvents.filter((e) => e.scorer_id === 'OPPONENT')
    );
    const relevantSaves = activePoolSaveEvents.filter((e) => matchIds.has(e.match_id));
    const saveDetails = summarizeSaveDetails(relevantSaves, activePoolSquad);
    const relevantDCs = activePoolDCEvents.filter((e) => matchIds.has(e.match_id));
    const dcDetails = summarizeDCDetails(relevantDCs, activePoolSquad);

    // Zero-Tap Defensive Leaders
    // 1. "The Brick Wall" — highest DC per game (among players with DC > 0)
    const dcPool = statsSummary.playerList.filter((p) => p.dc > 0);
    const qualifiedDC = dcPool.filter((p) => p.appearances >= minApps);
    const dcCandidates = (qualifiedDC.length > 0 ? qualifiedDC : dcPool)
      .sort((a, b) => b.dcPerGame - a.dcPerGame || b.dc - a.dc);
    const topDCPerGame = dcCandidates.length > 0 ? dcCandidates[0].dcPerGame : 0;
    const brickWallLeaders = dcCandidates.filter((p) => Math.abs(p.dcPerGame - topDCPerGame) < 0.001);

    // 2. "Safe Hands" — highest GK Save % (among keepers with at least 1 save)
    const safeHandsCandidates = statsSummary.playerList
      .filter((p) => p.savePct !== null && p.saves > 0)
      .sort((a, b) => b.savePct - a.savePct || b.saves - a.saves);
    const topSavePct = safeHandsCandidates.length > 0 ? safeHandsCandidates[0].savePct : 0;
    const safeHandsLeaders = safeHandsCandidates.filter((p) => p.savePct === topSavePct);

    // 3. "Shutdown Specialist" — outfield player with most clean sheets (tiebreak: lowest GA/game)
    const shutdownCandidates = statsSummary.playerList
      .filter((p) => (p.outfieldCleanSheets || 0) > 0)
      .sort((a, b) => (b.outfieldCleanSheets || 0) - (a.outfieldCleanSheets || 0) || (a.outfieldGAPerGame ?? 99) - (b.outfieldGAPerGame ?? 99));
    const topOutfieldCS = shutdownCandidates.length > 0 ? shutdownCandidates[0].outfieldCleanSheets : 0;
    const topOutfieldGA = shutdownCandidates.length > 0 ? (shutdownCandidates[0].outfieldGAPerGame ?? 99) : 99;
    const shutdownLeaders = shutdownCandidates.filter(
      (p) => p.outfieldCleanSheets === topOutfieldCS && Math.abs((p.outfieldGAPerGame ?? 99) - topOutfieldGA) < 0.001
    );

    return {
      scoredFirstMatches,
      scoredFirstWins,
      scoredFirstDraws,
      scoredFirstLosses,
      scoredFirstWinRate,
      leadsDropped,
      concededFirstMatches,
      comebackWins,
      comebackDraws,
      totalTeamGoalsWithEvents,
      assistedGoalsCount,
      assistedPercent,
      topIcebreakers,
      icebreakerLeaders,
      topSoloScorers,
      soloLeaders,
      topDistributors,
      distributorLeaders,
      reliableLeaders,
      finisherLeaders,
      impactLeaders,
      periodTrackedMatches,
      htMatrix,
      firstHalfGF,
      firstHalfGA,
      secondHalfGF,
      secondHalfGA,
      extraTimeGF,
      extraTimeGA,
      fastStarterLeaders,
      strongFinisherLeaders,
      shots1H,
      shots2H,
      streaks,
      xgThreatLeaders,
      xgOverPerformerLeaders,
      longRangeLeaders,
      goalDetails,
      concededDetails,
      saveDetails,
      dcDetails,
      brickWallLeaders,
      safeHandsLeaders,
      shutdownLeaders
    };
  }, [filteredMatches, activePoolGoalEvents, activePoolAttemptEvents, activePoolSaveEvents, activePoolDCEvents, activePoolSquad, statsSummary.playerList, minFinisherAttempts]);

  // ==========================================
  // Recent Form Calculation
  // ==========================================
  const recentEligibleMatches = useMemo(() => {
    return [...filteredMatches]
      .filter((m) => m.team_goals !== undefined && m.opponent_goals !== undefined)
      .sort((a, b) => {
        const dateDiff = new Date(b.date) - new Date(a.date);
        if (dateDiff !== 0) return dateDiff;
        if (b.created_at && a.created_at) {
          return new Date(b.created_at) - new Date(a.created_at);
        }
        return (b.id || 0) - (a.id || 0);
      });
  }, [filteredMatches]);

  const availableMatchCount = recentEligibleMatches.length;
  const effectiveWindow = Math.min(formWindow, availableMatchCount);
  const formMatches = useMemo(() => {
    return recentEligibleMatches.slice(0, effectiveWindow);
  }, [recentEligibleMatches, effectiveWindow]);

  const teamFormStats = useMemo(() => {
    if (formMatches.length === 0) {
      return { matches: [], wins: 0, draws: 0, losses: 0, points: 0, maxPoints: 0, goalsFor: 0, goalsAgainst: 0, cleanSheets: 0 };
    }
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let goalsFor = 0;
    let goalsAgainst = 0;
    let cleanSheets = 0;

    const matchesList = formMatches.map((m) => {
      const gf = m.team_goals || 0;
      const ga = m.opponent_goals || 0;
      goalsFor += gf;
      goalsAgainst += ga;
      let result = 'D';
      if (!m.hide_score) {
        if (gf > ga) {
          result = 'W';
          wins++;
        } else if (gf === ga) {
          result = 'D';
          draws++;
        } else {
          result = 'L';
          losses++;
        }
        if (ga === 0) cleanSheets++;
      }
      return {
        id: m.id,
        date: m.date,
        opponent: m.opponent || 'Opponent',
        team_goals: gf,
        opponent_goals: ga,
        result,
        hide_score: m.hide_score
      };
    });

    const points = (wins * 3) + draws;
    const maxPoints = formMatches.length * 3;

    return {
      matches: matchesList,
      wins,
      draws,
      losses,
      points,
      maxPoints,
      goalsFor,
      goalsAgainst,
      cleanSheets
    };
  }, [formMatches]);

  const playerFormData = useMemo(() => {
    if (formMatches.length === 0) return [];

    const playerAgg = {};
    activePoolSquad.forEach((p) => {
      playerAgg[p.id] = {
        id: p.id,
        name: p.name,
        position: p.position,
        appearances: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        attempts: 0,
        dc: 0,
        cleanSheets: 0,
        matchContributions: []
      };
    });

    formMatches.forEach((m) => {
      const matchStats = m.stats || {};
      Object.keys(matchStats).forEach((pid) => {
        if (!playerAgg[pid]) {
          playerAgg[pid] = {
            id: pid,
            name: 'Unknown Player',
            position: 'FW',
            appearances: 0,
            goals: 0,
            assists: 0,
            saves: 0,
            attempts: 0,
            dc: 0,
            cleanSheets: 0,
            matchContributions: []
          };
        }
      });

      Object.keys(playerAgg).forEach((pid) => {
        const pStat = matchStats[pid];
        if (pStat) {
          const g = pStat.goals || 0;
          const a = pStat.assists || 0;
          const s = pStat.saves || 0;
          const att = pStat.attempts || 0;
          const dc = pStat.defensive_contributions || 0;
          const isGk = !!pStat.is_goalkeeper;
          const cs = isGk && m.opponent_goals === 0 && !m.hide_score ? 1 : 0;

          playerAgg[pid].appearances += 1;
          playerAgg[pid].goals += g;
          playerAgg[pid].assists += a;
          playerAgg[pid].saves += s;
          playerAgg[pid].attempts += att;
          playerAgg[pid].dc += dc;
          playerAgg[pid].cleanSheets += cs;

          playerAgg[pid].matchContributions.push({
            matchId: m.id,
            opponent: m.opponent || 'Opponent',
            played: true,
            goals: g,
            assists: a,
            saves: s,
            attempts: att,
            dc: dc,
            isGoalkeeper: isGk,
            cleanSheet: cs === 1
          });
        } else {
          playerAgg[pid].matchContributions.push({
            matchId: m.id,
            opponent: m.opponent || 'Opponent',
            played: false,
            goals: 0,
            assists: 0,
            saves: 0,
            attempts: 0,
            dc: 0,
            isGoalkeeper: false,
            cleanSheet: false
          });
        }
      });
    });

    const activePlayers = Object.values(playerAgg).filter((p) => p.appearances > 0);

    return activePlayers.map((p) => ({
      ...p,
      ga: p.goals + p.assists
    }));
  }, [formMatches, activePoolSquad]);

  const maxRecentGA = useMemo(() => {
    if (playerFormData.length === 0) return 0;
    return Math.max(...playerFormData.map((p) => p.ga));
  }, [playerFormData]);

  const handleFormSort = (field) => {
    if (formSortField === field) {
      setFormSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setFormSortField(field);
      setFormSortDirection(field === 'name' || field === 'position' ? 'asc' : 'desc');
    }
  };

  const sortedPlayerForm = useMemo(() => {
    return [...playerFormData].sort((a, b) => {
      let valA, valB;
      switch (formSortField) {
        case 'name':
          valA = a.name.toLowerCase();
          valB = b.name.toLowerCase();
          return formSortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'position':
          valA = a.position;
          valB = b.position;
          return formSortDirection === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        case 'appearances':
          valA = a.appearances;
          valB = b.appearances;
          break;
        case 'goals':
          valA = a.goals;
          valB = b.goals;
          break;
        case 'assists':
          valA = a.assists;
          valB = b.assists;
          break;
        case 'saves':
          valA = a.saves;
          valB = b.saves;
          break;
        case 'cleanSheets':
          valA = a.cleanSheets;
          valB = b.cleanSheets;
          break;
        case 'ga':
        default:
          valA = a.ga;
          valB = b.ga;
          break;
      }
      if (valA !== valB) {
        return formSortDirection === 'asc' ? valA - valB : valB - valA;
      }
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (b.assists !== a.assists) return b.assists - a.assists;
      return a.name.localeCompare(b.name);
    });
  }, [playerFormData, formSortField, formSortDirection]);

  // Limit to top 5 performers unless expanded by the user
  const displayedPlayerForm = useMemo(() => {
    return isFormExpanded ? sortedPlayerForm : sortedPlayerForm.slice(0, 5);
  }, [isFormExpanded, sortedPlayerForm]);

  const renderFormSortIndicator = (field) => {
    if (formSortField !== field) {
      return <ArrowUpDown size={12} style={{ opacity: 0.35, marginLeft: '0.2rem' }} />;
    }
    return formSortDirection === 'asc' ? (
      <ChevronUp size={14} style={{ color: 'var(--color-primary-dark)', marginLeft: '0.2rem' }} />
    ) : (
      <ChevronDown size={14} style={{ color: 'var(--color-primary-dark)', marginLeft: '0.2rem' }} />
    );
  };

  return (
    <div className="app-container app-view-stats">
      <TopNav
        title="Team Analytics"
        showTabs={true}
        currentView="stats"
        setCurrentView={setCurrentView}
        teamInfo={teamInfo}
        allTeams={allTeams}
        allClubs={allClubs}
        currentUserProfile={currentUserProfile}
        onSelectTeam={(t) => {
          setSeasonScope('CURRENT');
          setSelectedMatchIds(null);
          if (onSelectTeam) onSelectTeam(t);
        }}
        onAddNewTeam={onAddNewTeam}
        seasonScope={seasonScope}
        onSelectSeasonScope={(scope) => {
          setSeasonScope(scope);
          setSelectedMatchIds(null);
        }}
      />

      <div className="view-container">
        {/* Competition & Season Scope Filter Bar */}
        {(availableCompetitions.length > 0 || (allTeams && allTeams.length > 1)) && (
          <div className="competition-filter-bar" style={{ alignItems: 'center' }}>
            {mainCompetitionCount > 0 && (
              <button
                className={`btn-comp-filter ${selectedCompetition === 'ALL' ? 'active' : ''}`}
                title="Combined League & Cup stats (excludes Tournaments and Friendlies)"
                onClick={() => {
                  setUserChoseCompetition(true);
                  setSelectedCompetition('ALL');
                  setSelectedTournament('ALL');
                  setSelectedMatchIds(null);
                }}
              >
                All Competitions ({mainCompetitionCount})
              </button>
            )}
            {availableCompetitions.map((comp) => {
              const count = activePoolMatches.filter((m) => m.competition === comp).length;
              return (
                <button
                  key={comp}
                  className={`btn-comp-filter ${selectedCompetition === comp ? 'active' : ''}`}
                  onClick={() => {
                    setUserChoseCompetition(true);
                    setSelectedCompetition(comp);
                    setSelectedTournament('ALL');
                    setSelectedMatchIds(null);
                  }}
                >
                  {comp === 'Tournament' ? 'Tournaments' : comp} ({count})
                </button>
              );
            })}

            {allTeams && allTeams.length > 1 && (
              <button
                type="button"
                className={`btn-comp-filter ${seasonScope === 'ALL_TIME' ? 'active' : ''}`}
                onClick={() => {
                  const nextScope = seasonScope === 'ALL_TIME' ? 'CURRENT' : 'ALL_TIME';
                  setSeasonScope(nextScope);
                  setSelectedMatchIds(null);
                }}
                title={seasonScope === 'ALL_TIME' ? 'Switch back to current season only' : 'View combined stats across all seasons'}
              >
                All Time ({allSeasonsMatches.length})
              </button>
            )}

            {activePoolMatches.length > 0 && (
              <button
                type="button"
                className={`btn-comp-filter btn-match-selector-toggle ${showMatchSelector || isCustomMatchSelection ? 'active' : ''}`}
                onClick={() => setShowMatchSelector((prev) => !prev)}
                style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                title="Select or deselect specific matches and tournaments"
              >
                <Filter size={13} />
                <span>
                  {isCustomMatchSelection
                    ? `Selected (${filteredMatches.length}/${competitionFilteredMatches.length})`
                    : 'Select Matches'}
                </span>
                {showMatchSelector ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            )}
          </div>
        )}

        {/* Tournament Sub-filter Pills if Tournament is active and multiple exist */}
        {selectedCompetition === 'Tournament' && availableTournaments.length > 1 && (
          <div className="competition-filter-bar" style={{ marginTop: '-0.5rem', marginBottom: '1.25rem' }}>
            <button
              className={`btn-comp-filter ${selectedTournament === 'ALL' ? 'active' : ''}`}
              style={{ fontSize: '0.72rem', padding: '0.2rem 0.65rem' }}
              onClick={() => setSelectedTournament('ALL')}
            >
              All Tournaments
            </button>
            {availableTournaments.map((tName) => (
              <button
                key={tName}
                className={`btn-comp-filter ${selectedTournament === tName ? 'active' : ''}`}
                style={{ fontSize: '0.72rem', padding: '0.2rem 0.65rem' }}
                onClick={() => setSelectedTournament(tName)}
              >
                {tName}
              </button>
            ))}
          </div>
        )}

        {/* Expandable Match & Tournament Checkbox Selector */}
        {showMatchSelector && competitionFilteredMatches.length > 0 && (
          <div className="card match-selector-panel" style={{ marginBottom: '1.25rem', padding: '0.9rem 1rem' }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckSquare size={16} color="var(--color-primary-dark)" />
                <span style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--color-text-main)' }}>
                  Filter Matches &amp; Tournaments
                </span>
                <span className="badge-form-count">
                  {filteredMatches.length} of {competitionFilteredMatches.length} included
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <button
                  type="button"
                  className="btn-selector-action"
                  onClick={() => setSelectedMatchIds(null)}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="btn-selector-action"
                  onClick={() => setSelectedMatchIds(new Set())}
                >
                  Deselect All
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setShowMatchSelector(false)}
                  style={{ padding: '0.2rem' }}
                  title="Close match selector"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Tournaments Quick Checkboxes (if any exist in current view) */}
            {(() => {
              const visibleTournaments = availableTournaments.filter((tName) =>
                competitionFilteredMatches.some((m) => getMatchTournamentName(m) === tName)
              );
              if (visibleTournaments.length === 0) return null;
              return (
                <div style={{ marginBottom: '0.8rem', paddingBottom: '0.7rem', borderBottom: '1px solid var(--color-border-light)' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: '0.4rem', letterSpacing: '0.03em' }}>
                    Tournaments
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {visibleTournaments.map((tName) => {
                      const tMatches = competitionFilteredMatches.filter((m) => getMatchTournamentName(m) === tName);
                      const selectedCount = tMatches.filter((m) => isMatchSelected(m.id)).length;
                      const allSelected = selectedCount === tMatches.length && tMatches.length > 0;
                      const someSelected = selectedCount > 0 && !allSelected;

                      return (
                        <div
                          key={tName}
                          className={`match-selector-tourney-chip ${allSelected ? 'selected' : someSelected ? 'partial' : ''}`}
                          onClick={() => toggleTournamentSelection(tName)}
                        >
                          <input
                            type="checkbox"
                            checked={allSelected}
                            onChange={() => { }}
                            style={{ accentColor: 'var(--color-primary)', cursor: 'pointer', margin: 0 }}
                          />
                          <span>{tName}</span>
                          <span className="tourney-chip-count">
                            {selectedCount}/{tMatches.length}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Individual Matches Checklist */}
            <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', marginBottom: '0.4rem', letterSpacing: '0.03em' }}>
              Matches ({sortedSelectorMatches.length})
            </div>
            <div className="match-selector-list">
              {sortedSelectorMatches.map((m) => {
                const checked = isMatchSelected(m.id);
                const dateStr = m.date
                  ? new Date(m.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                  : '';
                const tName = getMatchTournamentName(m);
                const tRound = getMatchTournamentRound(m);
                const compLabel = tName
                  ? `${tName}${tRound ? ` • ${tRound}` : ''}`
                  : (m.competition || 'Friendly');
                const gf = m.team_goals || 0;
                const ga = m.opponent_goals || 0;
                const res = m.hide_score ? null : gf > ga ? 'W' : gf === ga ? 'D' : 'L';

                return (
                  <label
                    key={m.id}
                    className={`match-selector-item ${checked ? 'selected' : 'deselected'}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMatchSelection(m.id)}
                      style={{ accentColor: 'var(--color-primary)', cursor: 'pointer', margin: 0, flexShrink: 0 }}
                    />
                    <div className="match-selector-item-main">
                      <span className="match-selector-opp">vs {m.opponent || 'Opponent'}</span>
                      <span className="match-selector-meta">
                        {dateStr && <span>{dateStr}</span>}
                        {dateStr && compLabel && <span>•</span>}
                        <span>{compLabel}</span>
                      </span>
                    </div>
                    <span className={`match-selector-score ${res ? res.toLowerCase() : ''}`}>
                      {m.hide_score ? 'Played' : `${gf}-${ga} ${res}`}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Stats Sub-Navigation Tabs */}
        <div className="stats-subtabs" role="tablist" aria-label="Stats sections">
          {[
            { id: 'overview', label: 'Overview', visible: true },
            { id: 'squad', label: 'Squad', visible: true },
            { id: 'shots', label: 'Shots', visible: showShotPitchMap },
            { id: 'dynamics', label: 'Dynamics', visible: showMatchDynamics || topCombinations.length > 0 }
          ]
            .filter((t) => t.visible)
            .map((tab) => {
              const effectiveTab =
                (activeStatsTab === 'shots' && !showShotPitchMap) ||
                (activeStatsTab === 'dynamics' && !showMatchDynamics && topCombinations.length === 0)
                  ? 'overview'
                  : activeStatsTab;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTab === tab.id}
                  className={`stats-subtab-btn ${effectiveTab === tab.id ? 'active' : ''}`}
                  onClick={() => setActiveStatsTab(tab.id)}
                >
                  {tab.label}
                </button>
              );
            })}
        </div>

        {/* Overview Tab: Key Metrics, Recent Form & Leaderboards */}
        {((activeStatsTab === 'overview') ||
          (activeStatsTab === 'shots' && !showShotPitchMap) ||
          (activeStatsTab === 'dynamics' && !showMatchDynamics && topCombinations.length === 0)) && (
          <>
        {/* Key Metrics Grid */}
        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-card-title">
              <Activity size={16} /> Matches Played
            </div>
            <div className="stat-card-value">{statsSummary.played}</div>
            <div className="stat-card-subtitle">
              {statsSummary.wins}W - {statsSummary.draws}D - {statsSummary.losses}L
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-card-title">
              <Trophy size={16} /> Win Rate
            </div>
            <div className="stat-card-value">{statsSummary.winRate}%</div>
            <div className="stat-card-subtitle">{statsSummary.wins} Wins</div>
          </div>

          <div className="stat-card">
            <div className="stat-card-title">
              <Flame size={16} /> Goals Scored
            </div>
            <div className="stat-card-value">{statsSummary.goalsFor}</div>
            <div className="stat-card-subtitle">GD: {statsSummary.goalDiff >= 0 ? `+${statsSummary.goalDiff}` : statsSummary.goalDiff}</div>
          </div>

          <div className="stat-card">
            <div className="stat-card-title">
              <Shield size={16} /> Clean Sheets
            </div>
            <div className="stat-card-value">{statsSummary.cleanSheets}</div>
            <div className="stat-card-subtitle">Conceded: {statsSummary.goalsAgainst}</div>
          </div>
        </div>

        {/* Recent Form Section */}
        {availableMatchCount > 0 && (
          <div className="card mt-4 form-card">
            <div className="form-card-header">
              <div className="flex-row gap-2" style={{ alignItems: 'center' }}>
                <TrendingUp size={20} color="var(--color-primary-dark)" />
                <h2 className="title-md" style={{ margin: 0 }}>
                  Recent Form
                </h2>
                {sortedPlayerForm.length > 5 && (
                  <span className="badge-form-count">
                    {isFormExpanded ? `All ${sortedPlayerForm.length}` : `Top 5 of ${sortedPlayerForm.length}`}
                  </span>
                )}
              </div>

              {/* Window Switcher: Last 3 or Last 5 */}
              <div className="form-window-toggle">
                <button
                  type="button"
                  className={`btn-form-window ${formWindow === 3 ? 'active' : ''}`}
                  onClick={() => setFormWindow(3)}
                >
                  Last 3
                </button>
                <button
                  type="button"
                  className={`btn-form-window ${formWindow === 5 ? 'active' : ''}`}
                  onClick={() => setFormWindow(5)}
                >
                  Last 5
                </button>
              </div>
            </div>

            {/* Team Form Strip */}
            <div className="team-form-strip">
              <div className="team-form-matches">
                {teamFormStats.matches.map((m) => {
                  const badgeClass = m.result === 'W' ? 'win' : m.result === 'D' ? 'draw' : 'loss';
                  const dateStr = m.date
                    ? new Date(m.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
                    : '';
                  return (
                    <div
                      key={m.id}
                      className={`form-match-badge ${badgeClass}`}
                      title={`${m.opponent} (${dateStr}): ${m.team_goals}-${m.opponent_goals}`}
                    >
                      <div className="form-match-res-circle">{m.result}</div>
                      <div className="form-match-info">
                        <span className="form-match-score">
                          {m.hide_score ? 'Played' : `${m.team_goals}-${m.opponent_goals}`}
                        </span>
                        <span className="form-match-opp" title={m.opponent}>vs {m.opponent}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="team-form-summary">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="team-form-pts">
                    {teamFormStats.points}/{teamFormStats.maxPoints} pts
                  </span>
                  <span>•</span>
                  <span>
                    {teamFormStats.wins}W {teamFormStats.draws}D {teamFormStats.losses}L
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span>
                    {teamFormStats.goalsFor} GF · {teamFormStats.goalsAgainst} GA
                  </span>
                  {availableMatchCount < formWindow && (
                    <span style={{ fontStyle: 'italic', opacity: 0.8 }}>
                      (All {availableMatchCount} games)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Player Recent Form Table */}
            <div style={{ overflowX: 'auto' }}>
              <table className="stats-table form-table">
                <thead>
                  <tr>
                    <th onClick={() => handleFormSort('name')} style={{ cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        Player {renderFormSortIndicator('name')}
                      </div>
                    </th>
                    {!teamInfo.hide_positions && (
                      <th onClick={() => handleFormSort('position')} style={{ cursor: 'pointer' }}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          Pos {renderFormSortIndicator('position')}
                        </div>
                      </th>
                    )}
                    <th onClick={() => handleFormSort('appearances')} style={{ cursor: 'pointer', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        Apps {renderFormSortIndicator('appearances')}
                      </div>
                    </th>
                    <th onClick={() => handleFormSort('goals')} style={{ cursor: 'pointer', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        Goals {renderFormSortIndicator('goals')}
                      </div>
                    </th>
                    <th onClick={() => handleFormSort('assists')} style={{ cursor: 'pointer', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        Asts {renderFormSortIndicator('assists')}
                      </div>
                    </th>
                    <th onClick={() => handleFormSort('ga')} style={{ cursor: 'pointer', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        G+A {renderFormSortIndicator('ga')}
                      </div>
                    </th>
                    <th style={{ textAlign: 'center' }}>
                      <div className="form-match-header-group">
                        {formMatches.map((m, idx) => (
                          <Fragment key={m.id || idx}>
                            {idx > 0 && <div className="form-match-header-divider" />}
                            <div className="form-match-header-col" title={`vs ${m.opponent}`}>
                              M{idx + 1}
                            </div>
                          </Fragment>
                        ))}
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {displayedPlayerForm.map((p) => {
                    return (
                      <tr key={p.id}>
                        <td style={{ fontWeight: 600 }}>
                          <div style={{ display: 'flex', alignItems: 'center' }}>
                            <span>{p.name}</span>
                          </div>
                        </td>
                        {!teamInfo.hide_positions && (
                          <td>
                            <span className="badge-pos">{p.position}</span>
                          </td>
                        )}
                        <td style={{ textAlign: 'center' }}>{p.appearances}</td>
                        <td style={{ textAlign: 'center', fontWeight: p.goals > 0 ? 700 : 400, color: p.goals > 0 ? '#ca5d03' : 'inherit' }}>
                          {p.goals}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: p.assists > 0 ? 700 : 400, color: p.assists > 0 ? 'var(--color-secondary-dark)' : 'inherit' }}>
                          {p.assists}
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 800, color: formSortField === 'ga' ? 'var(--color-stat-involvements)' : 'inherit' }}>
                          {p.ga}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div className="form-match-pill-group">
                            {p.matchContributions.map((mc, idx) => (
                              <Fragment key={idx}>
                                {idx > 0 && <div className="form-match-divider" />}
                                {!mc.played ? (
                                  <div className="form-match-slot dnp" title={`vs ${mc.opponent}: Did not play`}>
                                    <span className="form-match-pill dnp">-</span>
                                  </div>
                                ) : !(mc.goals > 0 || mc.assists > 0 || mc.cleanSheet || mc.saves > 0) ? (
                                  <div className="form-match-slot" title={`vs ${mc.opponent}: Played`}>
                                    <span className="form-match-pill played-blank">✓</span>
                                  </div>
                                ) : (
                                  <div className="form-match-slot" title={`vs ${mc.opponent}`}>
                                    {mc.goals > 0 && (
                                      <span className="form-match-pill has-goal" title={`vs ${mc.opponent}: ${mc.goals} ${mc.goals === 1 ? 'goal' : 'goals'}`}>
                                        ⚽<span className="pill-count">{mc.goals}</span>
                                      </span>
                                    )}
                                    {mc.assists > 0 && (
                                      <span className="form-match-pill has-assist" title={`vs ${mc.opponent}: ${mc.assists} ${mc.assists === 1 ? 'assist' : 'assists'}`}>
                                        🎯<span className="pill-count">{mc.assists}</span>
                                      </span>
                                    )}
                                    {mc.cleanSheet && (
                                      <span className="form-match-pill has-cs" title={`vs ${mc.opponent}: Clean Sheet`}>
                                        🛡️<span className="pill-count">CS</span>
                                      </span>
                                    )}
                                    {mc.saves > 0 && (
                                      <span className="form-match-pill has-saves" title={`vs ${mc.opponent}: ${mc.saves} ${mc.saves === 1 ? 'save' : 'saves'}`}>
                                        🧤<span className="pill-count">{mc.saves}</span>
                                      </span>
                                    )}
                                  </div>
                                )}
                              </Fragment>
                            ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {displayedPlayerForm.length === 0 && (
                    <tr>
                      <td colSpan={teamInfo.hide_positions ? 6 : 7} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--color-text-muted)' }}>
                        No player appearances in recent matches.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Expand / Collapse Toggle for Top 5 vs All */}
            {sortedPlayerForm.length > 5 && (
              <div style={{ textAlign: 'center', padding: '0.75rem 1rem', borderTop: '1px solid var(--color-border-light)' }}>
                <button
                  type="button"
                  className="btn-form-expand"
                  onClick={() => setIsFormExpanded((prev) => !prev)}
                >
                  {isFormExpanded ? (
                    <>
                      Show Top 5 <ChevronUp size={15} />
                    </>
                  ) : (
                    <>
                      View All ({sortedPlayerForm.length} Players) <ChevronDown size={15} />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Leaderboards */}
        <div className="card mt-4">
          <h2 className="title-md mb-4 flex-row gap-2">
            <Trophy size={20} color="var(--color-primary)" /> Leaderboards
          </h2>

          <div className="leaderboard-grid">
            {/* Top Goals */}
            <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('goals')} style={{ cursor: 'pointer', position: 'relative' }}>
              <div className="leaderboard-box-title goals" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><Target size={16} /> Top Goals</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
              </div>
              {statsSummary.topScorers.filter((p) => p.goals > 0).length === 0 ? (
                <div className="empty-sub">No goals recorded yet</div>
              ) : (
                statsSummary.topScorers
                  .filter((p) => p.goals > 0)
                  .map((p, idx) => (
                    <div key={p.id} className="leaderboard-row">
                      <span className="rank">{idx + 1}.</span>
                      <span className="p-name">{p.name}</span>
                      <span className="p-score goals">{p.goals}</span>
                    </div>
                  ))
              )}
            </div>

            {/* Top Assists */}
            <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('assists')} style={{ cursor: 'pointer', position: 'relative' }}>
              <div className="leaderboard-box-title assists" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><Award size={16} /> Top Assists</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
              </div>
              {statsSummary.topAssists.filter((p) => p.assists > 0).length === 0 ? (
                <div className="empty-sub">No assists recorded yet</div>
              ) : (
                statsSummary.topAssists
                  .filter((p) => p.assists > 0)
                  .map((p, idx) => (
                    <div key={p.id} className="leaderboard-row">
                      <span className="rank">{idx + 1}.</span>
                      <span className="p-name">{p.name}</span>
                      <span className="p-score assists">{p.assists}</span>
                    </div>
                  ))
              )}
            </div>

            {/* Top Goal Involvements */}
            <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('involvements')} style={{ cursor: 'pointer', position: 'relative' }}>
              <div className="leaderboard-box-title involvements" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><Zap size={16} /> Goal Involvements</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
              </div>
              {statsSummary.topInvolvements.filter((p) => (p.goals + p.assists) > 0).length === 0 ? (
                <div className="empty-sub">No involvements yet</div>
              ) : (
                statsSummary.topInvolvements
                  .filter((p) => (p.goals + p.assists) > 0)
                  .map((p, idx) => (
                    <div key={p.id} className="leaderboard-row">
                      <span className="rank">{idx + 1}.</span>
                      <span className="p-name">{p.name}</span>
                      <span className="p-score involvements">
                        {p.goals + p.assists}
                      </span>
                    </div>
                  ))
              )}
            </div>

            {/* Top Defensive Contributions (when enabled) */}
            {showDC && (
              <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('dc')} style={{ cursor: 'pointer', position: 'relative' }}>
                <div className="leaderboard-box-title dc" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span><ShieldCheck size={16} /> Defensive Contributions</span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
                </div>
                {statsSummary.topDC.filter((p) => p.dc > 0).length === 0 ? (
                  <div className="empty-sub">No defensive contributions yet</div>
                ) : (
                  statsSummary.topDC
                    .filter((p) => p.dc > 0)
                    .map((p, idx) => (
                      <div key={p.id} className="leaderboard-row">
                        <span className="rank">{idx + 1}.</span>
                        <span className="p-name">{p.name}</span>
                        <span className="p-score dc">{p.dc}</span>
                      </div>
                    ))
                )}
              </div>
            )}

            {/* Top Saves */}
            <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('saves')} style={{ cursor: 'pointer', position: 'relative' }}>
              <div className="leaderboard-box-title saves" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><Shield size={16} /> Top Saves</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
              </div>
              {statsSummary.topSaves.filter((p) => p.saves > 0).length === 0 ? (
                <div className="empty-sub">No saves recorded yet</div>
              ) : (
                statsSummary.topSaves
                  .filter((p) => p.saves > 0)
                  .map((p, idx) => (
                    <div key={p.id} className="leaderboard-row">
                      <span className="rank">{idx + 1}.</span>
                      <span className="p-name">{p.name}</span>
                      <span className="p-score saves">{p.saves}</span>
                    </div>
                  ))
              )}
            </div>

            {/* Top Clean Sheets */}
            <div className="leaderboard-box" onClick={() => setExpandedLeaderboard('cleanSheets')} style={{ cursor: 'pointer', position: 'relative' }}>
              <div className="leaderboard-box-title cleanSheets" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span><Shield size={16} /> Top Clean Sheets</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
              </div>
              {statsSummary.topCleanSheets.filter((p) => p.cleanSheets > 0).length === 0 ? (
                <div className="empty-sub">No clean sheets recorded yet</div>
              ) : (
                statsSummary.topCleanSheets
                  .filter((p) => p.cleanSheets > 0)
                  .map((p, idx) => (
                    <div key={p.id} className="leaderboard-row">
                      <span className="rank">{idx + 1}.</span>
                      <span className="p-name">{p.name}</span>
                      <span className="p-score cleanSheets">{p.cleanSheets}</span>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
          </>
        )}

        {/* Dynamics Tab: Top Combinations, Match Dynamics & Milestones */}
        {activeStatsTab === 'dynamics' && (showMatchDynamics || topCombinations.length > 0) && (
          <>
        {/* Top Combinations */}
        {topCombinations.length > 0 && (
          <div className="card mt-4" onClick={() => setExpandedLeaderboard('combinations')} style={{ cursor: 'pointer', position: 'relative' }}>
            <h2 className="title-md mb-4 flex-between gap-2">
              <span className="flex-row gap-2"><Heart size={20} color="var(--color-primary-dark)" /> <span style={{ color: 'var(--color-primary-dark)' }}>Top Combinations</span></span>
              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>View All</span>
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
              Scorer &amp; assister pairs with the most linked goals this season.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {topCombinations.map((combo, idx) => (
                <div
                  key={idx}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.75rem',
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--radius-lg)',
                    background: idx === 0 ? 'var(--color-primary-light)' : 'var(--color-bg-body)',
                    border: '1px solid',
                    borderColor: idx === 0 ? 'var(--color-primary)' : 'var(--color-border-light)'
                  }}
                >
                  <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-muted)', width: '1.5rem' }}>
                    {idx + 1}.
                  </span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: idx === 0 ? 'var(--color-primary-dark)' : 'var(--color-text-main)' }}>
                      {combo.scorerName}
                      <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', margin: '0 0.4rem' }}>+</span>
                      {combo.assisterName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                      {combo.count} linked {combo.count === 1 ? 'goal' : 'goals'} together
                    </div>
                  </div>
                  <div style={{
                    fontWeight: 800, fontSize: '1.25rem',
                    color: idx === 0 ? 'var(--color-primary-dark)' : 'var(--color-text-main)',
                    background: idx === 0 ? 'transparent' : 'var(--color-border-light)',
                    padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-lg)'
                  }}>
                    {combo.count}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* In-Game Dynamics & Milestones Card */}
        {filteredMatches.length > 0 && showMatchDynamics && (
          <div className="card mt-4">
            <h2 className="title-md mb-3">
              Match Dynamics &amp; Milestones
            </h2>

            {/* Goal Event Dynamics */}
            <div className="dynamics-section mb-4">
              <h3 className="section-label mb-2">
                Goal Dynamics
              </h3>

              <div className="dynamics-grid">
                {/* Scoring First Card */}
                <div className="dynamics-stat-box" title="Team win percentage when scoring the opening goal of a match">
                  <div className="dynamics-stat-label">Scoring First Record</div>
                  <div className="dynamics-stat-value">
                    {goalDynamics.scoredFirstMatches > 0 ? (
                      <>
                        <span style={{ color: 'var(--color-success-dark)', fontWeight: 800 }}>
                          {goalDynamics.scoredFirstWinRate}%
                        </span>
                        <span className="dynamics-stat-sub">Win Rate when 1-0 up</span>
                      </>
                    ) : (
                      <span className="dynamics-stat-empty">No opening goals recorded</span>
                    )}
                  </div>
                  {goalDynamics.scoredFirstMatches > 0 && (
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.scoredFirstWins}W - {goalDynamics.scoredFirstDraws}D - {goalDynamics.scoredFirstLosses}L ({goalDynamics.leadsDropped} {goalDynamics.leadsDropped === 1 ? 'lead' : 'leads'} dropped)
                    </div>
                  )}
                </div>

                {/* Comeback Record */}
                <div className="dynamics-stat-box" title="Matches won or drawn after conceding the opening goal">
                  <div className="dynamics-stat-label">Comeback Record</div>
                  <div className="dynamics-stat-value">
                    {goalDynamics.concededFirstMatches > 0 ? (
                      <>
                        <span style={{ color: '#0891b2', fontWeight: 800 }}>
                          {goalDynamics.comebackWins} {goalDynamics.comebackWins === 1 ? 'Win' : 'Wins'}
                        </span>
                        <span className="dynamics-stat-sub">after conceding first</span>
                      </>
                    ) : (
                      <span className="dynamics-stat-empty">No comeback data yet</span>
                    )}
                  </div>
                  {goalDynamics.concededFirstMatches > 0 && (
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.comebackWins}W - {goalDynamics.comebackDraws}D rescued from {goalDynamics.concededFirstMatches} {goalDynamics.concededFirstMatches === 1 ? 'game' : 'games'}
                    </div>
                  )}
                </div>

                {/* Icebreaker */}
                <div className="dynamics-stat-box" title="Player who has scored the first goal of a match the most times">
                  <div className="dynamics-stat-label">The &quot;Icebreaker&quot;</div>
                  {goalDynamics.icebreakerLeaders.length > 0 ? (
                    <>
                      <div className="dynamics-stat-value" style={{ color: 'var(--color-secondary-dark)' }}>
                        {goalDynamics.icebreakerLeaders.map((p) => p.name).join(', ')}
                      </div>
                      <div className="dynamics-stat-footnote">
                        Scored the opening goal in {goalDynamics.icebreakerLeaders[0].count} {goalDynamics.icebreakerLeaders[0].count === 1 ? 'game' : 'games'}{goalDynamics.icebreakerLeaders.length > 1 ? ' each' : ''}
                      </div>
                    </>
                  ) : (
                    <div className="dynamics-stat-empty">No opening scorers yet</div>
                  )}
                </div>

                {/* Solo Specialist */}
                <div className="dynamics-stat-box" title="Player with the most individual goals scored without an assist">
                  <div className="dynamics-stat-label">The "Solo Specialist"</div>
                  {goalDynamics.soloLeaders.length > 0 ? (
                    <>
                      <div className="dynamics-stat-value" style={{ color: '#ea580c' }}>
                        {goalDynamics.soloLeaders.map((p) => p.name).join(', ')}
                      </div>
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.soloLeaders[0].count} unassisted {goalDynamics.soloLeaders[0].count === 1 ? 'goal' : 'goals'}{goalDynamics.soloLeaders.length > 1 ? ' each' : ''}
                      </div>
                    </>
                  ) : (
                    <div className="dynamics-stat-empty">No solo goals recorded</div>
                  )}
                </div>

                {/* Ultimate Distributor */}
                <div className="dynamics-stat-box" title="Player who has provided assists to the highest number of distinct teammates">
                  <div className="dynamics-stat-label">The "Ultimate Distributor"</div>
                  {goalDynamics.distributorLeaders.length > 0 ? (
                    <>
                      <div className="dynamics-stat-value" style={{ color: '#8b5cf6' }}>
                        {goalDynamics.distributorLeaders.map((p) => p.name).join(', ')}
                      </div>
                      <div className="dynamics-stat-footnote">
                        Assisted {goalDynamics.distributorLeaders[0].count} different {goalDynamics.distributorLeaders[0].count === 1 ? 'teammate' : 'teammates'}{goalDynamics.distributorLeaders.length > 1 ? ' each' : ''}
                      </div>
                    </>
                  ) : (
                    <div className="dynamics-stat-empty">No assists recorded yet</div>
                  )}
                </div>

                {/* Ever-Reliable (Efficiency Leader) */}
                {showEfficiencyRating && goalDynamics.reliableLeaders.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the highest percentage of matches where they contributed at least 1 goal or assist">
                    <div className="dynamics-stat-label">&quot;Ever-Reliable&quot; (Efficiency)</div>
                    <div className="dynamics-stat-value" style={{ color: 'var(--color-stat-involvements)' }}>
                      {goalDynamics.reliableLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      Involved in {goalDynamics.reliableLeaders[0].consistencyRate}% of games
                      {goalDynamics.reliableLeaders.every((p) => p.appearances === goalDynamics.reliableLeaders[0].appearances && p.gamesContributed === goalDynamics.reliableLeaders[0].gamesContributed)
                        ? ` (${goalDynamics.reliableLeaders[0].gamesContributed}/${goalDynamics.reliableLeaders[0].appearances} matches)`
                        : ` (${goalDynamics.reliableLeaders.map((p) => `${p.name}: ${p.gamesContributed}/${p.appearances}`).join(', ')})`
                      }
                    </div>
                  </div>
                )}

                {/* Clinical Finisher */}
                {showAttempts && goalDynamics.finisherLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title={`Player with the highest shot conversion percentage in matches where attempts were recorded (min. ${minFinisherAttempts} attempts)`}>
                    <div className="dynamics-stat-label">"Clinical Finisher" (Shot Conv.)</div>
                    <div className="dynamics-stat-value" style={{ color: '#ea580c' }}>
                      {goalDynamics.finisherLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.finisherLeaders[0].conversionRate}% conversion
                      {goalDynamics.finisherLeaders.every((p) => p.goalsInAttemptGames === goalDynamics.finisherLeaders[0].goalsInAttemptGames && p.attempts === goalDynamics.finisherLeaders[0].attempts)
                        ? ` (${goalDynamics.finisherLeaders[0].goalsInAttemptGames} ${goalDynamics.finisherLeaders[0].goalsInAttemptGames === 1 ? 'goal' : 'goals'} from ${goalDynamics.finisherLeaders[0].attempts} attempts)`
                        : ` (${goalDynamics.finisherLeaders.map((p) => `${p.name}: ${p.goalsInAttemptGames}/${p.attempts}`).join(', ')})`
                      }
                    </div>
                  </div>
                )}

                {/* Most Influential / Impact Leader */}
                {showPerformancePoints && goalDynamics.impactLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the highest overall performance score based on weighted match events (goals, assists, clean sheets, saves, DC)">
                    <div className="dynamics-stat-label">&quot;Most Influential&quot; (Impact Rating)</div>
                    <div className="dynamics-stat-value" style={{ color: '#10b981' }}>
                      {goalDynamics.impactLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.impactLeaders[0].performancePoints} total pts
                      {goalDynamics.impactLeaders.every((p) => p.performancePoints === goalDynamics.impactLeaders[0].performancePoints)
                        ? ` (${goalDynamics.impactLeaders[0].goals}G, ${goalDynamics.impactLeaders[0].assists}A, ${goalDynamics.impactLeaders[0].dc}DC, ${goalDynamics.impactLeaders[0].saves}S)`
                        : ` (${goalDynamics.impactLeaders.map((p) => `${p.name}: ${p.performancePoints} pts`).join(', ')})`
                      }
                    </div>
                  </div>
                )}

                {/* Fast Starter (1st Half Goals) */}
                {goalDynamics.periodTrackedMatches > 0 && goalDynamics.fastStarterLeaders.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the most 1st Half goals in half-tracked matches">
                    <div className="dynamics-stat-label">&quot;Fast Starter&quot; (1st Half)</div>
                    <div className="dynamics-stat-value" style={{ color: 'var(--color-primary-dark)' }}>
                      {goalDynamics.fastStarterLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.fastStarterLeaders[0].count} 1st-half {goalDynamics.fastStarterLeaders[0].count === 1 ? 'goal' : 'goals'}{goalDynamics.fastStarterLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {/* Strong Finisher (2nd Half Goals) */}
                {goalDynamics.periodTrackedMatches > 0 && goalDynamics.strongFinisherLeaders.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the most 2nd Half goals in half-tracked matches">
                    <div className="dynamics-stat-label">&quot;Strong Finisher&quot; (2nd Half)</div>
                    <div className="dynamics-stat-value" style={{ color: '#10b981' }}>
                      {goalDynamics.strongFinisherLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.strongFinisherLeaders[0].count} 2nd-half {goalDynamics.strongFinisherLeaders[0].count === 1 ? 'goal' : 'goals'}{goalDynamics.strongFinisherLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {/* xG & Shot Callouts */}
                {showShotPitchMap && (
                  <>
                    {goalDynamics.xgThreatLeaders.length > 0 && (
                      <div className="dynamics-stat-box" title="Player generating the highest total Expected Goals (xG) from mapped shots">
                        <div className="dynamics-stat-label">&quot;Highest Threat&quot; (xG)</div>
                        <div className="dynamics-stat-value" style={{ color: '#2563eb' }}>
                          {goalDynamics.xgThreatLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.xgThreatLeaders[0].totalXG.toFixed(2)} xG ({goalDynamics.xgThreatLeaders[0].shotMappedCount} mapped {goalDynamics.xgThreatLeaders[0].shotMappedCount === 1 ? 'shot' : 'shots'})
                        </div>
                      </div>
                    )}

                    {goalDynamics.xgOverPerformerLeaders.length > 0 && (
                      <div className="dynamics-stat-box" title="Player outperforming their Expected Goals (G − xG) by the widest positive margin">
                        <div className="dynamics-stat-label">&quot;Clinical Over-Performer&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: 'var(--color-success-dark)' }}>
                          {goalDynamics.xgOverPerformerLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          +{goalDynamics.xgOverPerformerLeaders[0].xgDiff.toFixed(2)} G−xG ({goalDynamics.xgOverPerformerLeaders[0].totalXG.toFixed(2)} xG)
                        </div>
                      </div>
                    )}

                    {goalDynamics.longRangeLeaders.length > 0 && (
                      <div className="dynamics-stat-box" title="Player with the most mapped goals scored from outside the penalty box">
                        <div className="dynamics-stat-label">&quot;Long-Range Specialist&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: '#7c3aed' }}>
                          {goalDynamics.longRangeLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.longRangeLeaders[0].count} outside-box {goalDynamics.longRangeLeaders[0].count === 1 ? 'goal' : 'goals'}{goalDynamics.longRangeLeaders.length > 1 ? ' each' : ''}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Goal Details Callouts (only rendered when stats exist) */}
                {(showGoalDetails || goalDynamics.goalDetails?.totalTagged > 0) && (
                  <>
                    {goalDynamics.goalDetails?.aerialLeaders?.length > 0 && (
                      <div className="dynamics-stat-box" title="Player with the most headed goals">
                        <div className="dynamics-stat-label">The &quot;Aerial Threat&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: '#ea580c' }}>
                          {goalDynamics.goalDetails.aerialLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.goalDetails.aerialLeaders[0].count} {goalDynamics.goalDetails.aerialLeaders[0].count === 1 ? 'header' : 'headers'}
                          {goalDynamics.goalDetails.aerialLeaders.length > 1 ? ' each' : ''}
                        </div>
                      </div>
                    )}

                    {goalDynamics.goalDetails?.setPieceLeaders?.length > 0 && (
                      <div className="dynamics-stat-box" title="Player with the most goals from corners, free-kicks, penalties, or throw-ins">
                        <div className="dynamics-stat-label">&quot;Set-Piece Specialist&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: '#7c3aed' }}>
                          {goalDynamics.goalDetails.setPieceLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.goalDetails.setPieceLeaders[0].count} set-piece {goalDynamics.goalDetails.setPieceLeaders[0].count === 1 ? 'goal' : 'goals'}
                          {goalDynamics.goalDetails.setPieceLeaders.length > 1 ? ' each' : ''}
                        </div>
                      </div>
                    )}

                    {goalDynamics.goalDetails?.twoFootedLeaders?.length > 0 && (
                      <div className="dynamics-stat-box" title="Player with the most balanced goals scored with both Left Foot and Right Foot">
                        <div className="dynamics-stat-label">&quot;Two-Footed&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: '#2563eb' }}>
                          {goalDynamics.goalDetails.twoFootedLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.goalDetails.twoFootedLeaders.length === 1
                            ? `${goalDynamics.goalDetails.twoFootedLeaders[0].left} Left · ${goalDynamics.goalDetails.twoFootedLeaders[0].right} Right`
                            : `${goalDynamics.goalDetails.twoFootedLeaders[0].left}L / ${goalDynamics.goalDetails.twoFootedLeaders[0].right}R each`
                          }
                        </div>
                      </div>
                    )}

                    {goalDynamics.goalDetails?.highlightReelLeaders?.length > 0 && (
                      <div className="dynamics-stat-box" title="Player with the most highlight finishes (volleys, overhead/bicycle kicks, chips, curlers, screamers, backheels)">
                        <div className="dynamics-stat-label">&quot;Highlight Reel&quot;</div>
                        <div className="dynamics-stat-value" style={{ color: '#db2777' }}>
                          {goalDynamics.goalDetails.highlightReelLeaders.map((p) => p.name).join(', ')}
                        </div>
                        <div className="dynamics-stat-footnote">
                          {goalDynamics.goalDetails.highlightReelLeaders[0].count} highlight {goalDynamics.goalDetails.highlightReelLeaders[0].count === 1 ? 'finish' : 'finishes'}
                          {goalDynamics.goalDetails.highlightReelLeaders.length > 1 ? ' each' : ''}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Defensive & Goalkeeper Callouts (each hidden when empty) */}
                {showDC && goalDynamics.brickWallLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Player averaging the most Defensive Contributions per match">
                    <div className="dynamics-stat-label">The &quot;Brick Wall&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#0891b2' }}>
                      {goalDynamics.brickWallLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.brickWallLeaders[0].dcPerGame.toFixed(1)} DC/game ({goalDynamics.brickWallLeaders[0].dc} total)
                    </div>
                  </div>
                )}

                {goalDynamics.safeHandsLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Goalkeeper with the highest save percentage (Saves ÷ (Saves + Goals Conceded))">
                    <div className="dynamics-stat-label">&quot;Safe Hands&quot; (Save %)</div>
                    <div className="dynamics-stat-value" style={{ color: 'var(--color-primary-dark)' }}>
                      {goalDynamics.safeHandsLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.safeHandsLeaders[0].savePct}% save rate ({goalDynamics.safeHandsLeaders[0].saves} saves · {goalDynamics.safeHandsLeaders[0].gkGoalsConceded || 0} conceded)
                    </div>
                  </div>
                )}

                {goalDynamics.shutdownLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Outfield player with the most team clean sheets played in">
                    <div className="dynamics-stat-label">&quot;Shutdown Specialist&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#059669' }}>
                      {goalDynamics.shutdownLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.shutdownLeaders[0].outfieldCleanSheets} clean {goalDynamics.shutdownLeaders[0].outfieldCleanSheets === 1 ? 'sheet' : 'sheets'} ({goalDynamics.shutdownLeaders[0].outfieldGAPerGame?.toFixed(2)} GA/game)
                    </div>
                  </div>
                )}

                {goalDynamics.saveDetails?.bigGameKeeperLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Goalkeeper with the most highlight saves (diving, reflex, fingertip, foot save, 1-on-1, rebound, or penalty saves)">
                    <div className="dynamics-stat-label">&quot;Big-Game Keeper&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#2563eb' }}>
                      {goalDynamics.saveDetails.bigGameKeeperLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.saveDetails.bigGameKeeperLeaders[0].count} highlight {goalDynamics.saveDetails.bigGameKeeperLeaders[0].count === 1 ? 'save' : 'saves'}
                      {goalDynamics.saveDetails.bigGameKeeperLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {goalDynamics.dcDetails?.tackleLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the most tagged tackles">
                    <div className="dynamics-stat-label">&quot;Tackle Machine&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#2563eb' }}>
                      {goalDynamics.dcDetails.tackleLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.dcDetails.tackleLeaders[0].count} {goalDynamics.dcDetails.tackleLeaders[0].count === 1 ? 'tackle' : 'tackles'}
                      {goalDynamics.dcDetails.tackleLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {goalDynamics.dcDetails?.interceptionLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the most tagged interceptions">
                    <div className="dynamics-stat-label">The &quot;Interceptor&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#7c3aed' }}>
                      {goalDynamics.dcDetails.interceptionLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.dcDetails.interceptionLeaders[0].count} {goalDynamics.dcDetails.interceptionLeaders[0].count === 1 ? 'interception' : 'interceptions'}
                      {goalDynamics.dcDetails.interceptionLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {goalDynamics.dcDetails?.lastDitchLeaders?.length > 0 && (
                  <div className="dynamics-stat-box" title="Player with the most defensive highlights (goal-line clearances, last-ditch tackles, crucial blocks)">
                    <div className="dynamics-stat-label">&quot;Last-Ditch Hero&quot;</div>
                    <div className="dynamics-stat-value" style={{ color: '#db2777' }}>
                      {goalDynamics.dcDetails.lastDitchLeaders.map((p) => p.name).join(', ')}
                    </div>
                    <div className="dynamics-stat-footnote">
                      {goalDynamics.dcDetails.lastDitchLeaders[0].count} highlight {goalDynamics.dcDetails.lastDitchLeaders[0].count === 1 ? 'action' : 'actions'}
                      {goalDynamics.dcDetails.lastDitchLeaders.length > 1 ? ' each' : ''}
                    </div>
                  </div>
                )}

                {/* Teamplay / Assisted Goals Ratio */}
                <div className="dynamics-stat-box dynamics-full-width">
                  <div className="flex-between mb-1">
                    <span className="dynamics-stat-label">Teamplay Index (Assisted Goals)</span>
                    <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--color-text-main)' }}>
                      {goalDynamics.totalTeamGoalsWithEvents > 0 ? `${goalDynamics.assistedPercent}% Assisted` : '0%'}
                    </span>
                  </div>
                  {goalDynamics.totalTeamGoalsWithEvents > 0 ? (
                    <>
                      <div className="teamplay-bar-track">
                        <div
                          className="teamplay-bar-fill"
                          style={{ width: `${goalDynamics.assistedPercent}%` }}
                        />
                      </div>
                      <div className="flex-between mt-1" style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                        <span>{goalDynamics.assistedGoalsCount} Assisted Goals</span>
                        <span>{goalDynamics.totalTeamGoalsWithEvents - goalDynamics.assistedGoalsCount} Solo / Unassisted</span>
                      </div>
                    </>
                  ) : (
                    <div className="dynamics-stat-empty">No recorded goal events</div>
                  )}
                </div>
              </div>
            </div>

            {/* Goal Breakdown (Scored With, Open Play vs Set Pieces, Build-Up, Finish Styles) */}
            {goalDynamics.goalDetails?.totalTagged > 0 && (
              <div className="dynamics-section mb-4">
                <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    Goal Breakdown
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    {goalDynamics.goalDetails.totalTagged} tagged {goalDynamics.goalDetails.totalTagged === 1 ? 'goal' : 'goals'}
                  </span>
                </div>

                <div className="goal-breakdown-grid">
                  {/* Scored With Card */}
                  {goalDynamics.goalDetails.finishCounts.length > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Scored With</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.goalDetails.taggedFinishCount} tagged
                        </span>
                      </div>
                      <div className="goal-breakdown-list">
                        {goalDynamics.goalDetails.finishCounts.map((item) => (
                          <div key={item.key} className="goal-breakdown-bar-row">
                            <div className="goal-breakdown-bar-head">
                              <span className="goal-breakdown-bar-label">{item.label}</span>
                              <span className="goal-breakdown-bar-val">
                                {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                              </span>
                            </div>
                            <div className="goal-breakdown-bar-track">
                              <div
                                className="goal-breakdown-bar-fill"
                                style={{ width: `${item.percent}%`, background: item.color }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Build-Up & Open Play vs Set Pieces Card */}
                  {goalDynamics.goalDetails.taggedSourceCount > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Build-Up &amp; Origin</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.goalDetails.taggedSourceCount} tagged
                        </span>
                      </div>
                      {/* Open Play vs Set Pieces split bar */}
                      <div className="goal-origin-split">
                        <div className="flex-between mb-1" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                          <span style={{ color: '#10b981' }}>
                            Open Play {goalDynamics.goalDetails.openPlayPercent}% ({goalDynamics.goalDetails.openPlayCount})
                          </span>
                          <span style={{ color: '#7c3aed' }}>
                            Set Pieces {goalDynamics.goalDetails.setPiecePercent}% ({goalDynamics.goalDetails.setPieceCount})
                          </span>
                        </div>
                        <div className="goal-origin-track">
                          <div
                            className="goal-origin-fill-open"
                            style={{ width: `${goalDynamics.goalDetails.openPlayPercent}%` }}
                          />
                          <div
                            className="goal-origin-fill-set"
                            style={{ width: `${goalDynamics.goalDetails.setPiecePercent}%` }}
                          />
                        </div>
                      </div>

                      <div className="goal-breakdown-list" style={{ marginTop: '0.75rem' }}>
                        {goalDynamics.goalDetails.sourceCounts.map((item) => (
                          <div key={item.key} className="goal-breakdown-bar-row">
                            <div className="goal-breakdown-bar-head">
                              <span className="goal-breakdown-bar-label">
                                {item.label}
                                <span className={`goal-breakdown-cat ${item.category === 'set_piece' ? 'set-piece' : 'open-play'}`}>
                                  {item.category === 'set_piece' ? 'Set Piece' : 'Open Play'}
                                </span>
                              </span>
                              <span className="goal-breakdown-bar-val">
                                {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                              </span>
                            </div>
                            <div className="goal-breakdown-bar-track">
                              <div
                                className="goal-breakdown-bar-fill"
                                style={{ width: `${item.percent}%`, background: item.color }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Finish Styles / Highlights Card */}
                  {goalDynamics.goalDetails.styleCounts.length > 0 && (
                    <div className="dynamics-stat-box dynamics-full-width">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Finish Styles &amp; Highlights</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.goalDetails.taggedStyleCount} tagged
                        </span>
                      </div>
                      <div className="goal-style-chips">
                        {goalDynamics.goalDetails.styleCounts.map((item) => (
                          <span
                            key={item.key}
                            className="goal-style-stat-chip"
                            style={{ borderColor: `${item.color}44`, background: `${item.color}12`, color: item.color }}
                          >
                            {item.isHighlight ? '★ ' : ''}{item.label}
                            <strong>{item.count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Conceded Goal Breakdown ("How We Concede" — only rendered when opponent goals are tagged) */}
            {goalDynamics.concededDetails?.taggedSourceCount > 0 && (
              <div className="dynamics-section mb-4">
                <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    How We Concede
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    {goalDynamics.concededDetails.taggedSourceCount} tagged conceded {goalDynamics.concededDetails.taggedSourceCount === 1 ? 'goal' : 'goals'}
                  </span>
                </div>
                <div className="dynamics-stat-box">
                  <div className="goal-origin-split">
                    <div className="flex-between mb-1" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                      <span style={{ color: '#ef4444' }}>
                        Open Play {goalDynamics.concededDetails.openPlayPercent}% ({goalDynamics.concededDetails.openPlayCount})
                      </span>
                      <span style={{ color: '#7c3aed' }}>
                        Set Pieces {goalDynamics.concededDetails.setPiecePercent}% ({goalDynamics.concededDetails.setPieceCount})
                      </span>
                    </div>
                    <div className="goal-origin-track">
                      <div
                        style={{ width: `${goalDynamics.concededDetails.openPlayPercent}%`, background: '#ef4444', height: '100%', transition: 'width 0.3s ease' }}
                      />
                      <div
                        className="goal-origin-fill-set"
                        style={{ width: `${goalDynamics.concededDetails.setPiecePercent}%` }}
                      />
                    </div>
                  </div>
                  <div className="goal-breakdown-list" style={{ marginTop: '0.75rem' }}>
                    {goalDynamics.concededDetails.sourceCounts.map((item) => (
                      <div key={item.key} className="goal-breakdown-bar-row">
                        <div className="goal-breakdown-bar-head">
                          <span className="goal-breakdown-bar-label">
                            {item.label}
                            <span className={`goal-breakdown-cat ${item.category === 'set_piece' ? 'set-piece' : 'open-play'}`}>
                              {item.category === 'set_piece' ? 'Set Piece' : 'Open Play'}
                            </span>
                          </span>
                          <span className="goal-breakdown-bar-val">
                            {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                          </span>
                        </div>
                        <div className="goal-breakdown-bar-track">
                          <div
                            className="goal-breakdown-bar-fill"
                            style={{ width: `${item.percent}%`, background: item.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Goalkeeper Save Breakdown (only rendered when saves are tagged) */}
            {goalDynamics.saveDetails?.totalTagged > 0 && (
              <div className="dynamics-section mb-4">
                <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    Goalkeeper Save Breakdown
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    {goalDynamics.saveDetails.totalTagged} tagged {goalDynamics.saveDetails.totalTagged === 1 ? 'save' : 'saves'}
                  </span>
                </div>
                <div className="goal-breakdown-grid">
                  {goalDynamics.saveDetails.typeCounts.length > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Save Type</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.saveDetails.taggedTypeCount} tagged
                        </span>
                      </div>
                      <div className="goal-breakdown-list">
                        {goalDynamics.saveDetails.typeCounts.map((item) => (
                          <div key={item.key} className="goal-breakdown-bar-row">
                            <div className="goal-breakdown-bar-head">
                              <span className="goal-breakdown-bar-label">
                                {item.isHighlight ? '★ ' : ''}{item.label}
                              </span>
                              <span className="goal-breakdown-bar-val">
                                {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                              </span>
                            </div>
                            <div className="goal-breakdown-bar-track">
                              <div className="goal-breakdown-bar-fill" style={{ width: `${item.percent}%`, background: item.color }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {goalDynamics.saveDetails.situationCounts.length > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Shot Situation</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.saveDetails.taggedSituationCount} tagged
                        </span>
                      </div>
                      <div className="goal-breakdown-list">
                        {goalDynamics.saveDetails.situationCounts.map((item) => (
                          <div key={item.key} className="goal-breakdown-bar-row">
                            <div className="goal-breakdown-bar-head">
                              <span className="goal-breakdown-bar-label">
                                {item.isHighlight ? '★ ' : ''}{item.label}
                              </span>
                              <span className="goal-breakdown-bar-val">
                                {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                              </span>
                            </div>
                            <div className="goal-breakdown-bar-track">
                              <div className="goal-breakdown-bar-fill" style={{ width: `${item.percent}%`, background: item.color }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Defensive Breakdown (only rendered when DC events are tagged) */}
            {goalDynamics.dcDetails?.totalTagged > 0 && (
              <div className="dynamics-section mb-4">
                <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: '0.35rem' }}>
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    Defensive Breakdown
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    {goalDynamics.dcDetails.totalTagged} tagged {goalDynamics.dcDetails.totalTagged === 1 ? 'action' : 'actions'}
                  </span>
                </div>
                <div className="goal-breakdown-grid">
                  {goalDynamics.dcDetails.typeCounts.length > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Defensive Actions</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.dcDetails.taggedTypeCount} tagged
                        </span>
                      </div>
                      <div className="goal-breakdown-list">
                        {goalDynamics.dcDetails.typeCounts.map((item) => (
                          <div key={item.key} className="goal-breakdown-bar-row">
                            <div className="goal-breakdown-bar-head">
                              <span className="goal-breakdown-bar-label">{item.label}</span>
                              <span className="goal-breakdown-bar-val">
                                {item.count} <span className="goal-breakdown-pct">({item.percent}%)</span>
                              </span>
                            </div>
                            <div className="goal-breakdown-bar-track">
                              <div className="goal-breakdown-bar-fill" style={{ width: `${item.percent}%`, background: item.color }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {goalDynamics.dcDetails.highlightCounts.length > 0 && (
                    <div className="dynamics-stat-box">
                      <div className="flex-between mb-2">
                        <span className="dynamics-stat-label">Defensive Highlights</span>
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                          {goalDynamics.dcDetails.taggedHighlightCount} tagged
                        </span>
                      </div>
                      <div className="goal-style-chips">
                        {goalDynamics.dcDetails.highlightCounts.map((item) => (
                          <span
                            key={item.key}
                            className="goal-style-stat-chip"
                            style={{ borderColor: `${item.color}44`, background: `${item.color}12`, color: item.color }}
                          >
                            ★ {item.label}
                            <strong>{item.count}</strong>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Half-Time & Period Splits */}
            {goalDynamics.periodTrackedMatches > 0 && (
              <div className="dynamics-section mb-4">
                <div className="flex-between mb-2">
                  <h3 className="section-label" style={{ marginBottom: 0 }}>
                    Half-Time &amp; Half Splits
                  </h3>
                  <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                    Based on {goalDynamics.periodTrackedMatches} half-tracked {goalDynamics.periodTrackedMatches === 1 ? 'match' : 'matches'}
                  </span>
                </div>

                {/* HT -> FT Outcome Matrix */}
                <div className="ht-matrix-grid">
                  <div className="ht-matrix-card" title="Full-time results in matches where the team led at half-time">
                    <div className="dynamics-stat-label">Leading at HT</div>
                    <div className="dynamics-stat-value">
                      {goalDynamics.htMatrix.leading.played > 0 ? (
                        <>
                          <span style={{ color: 'var(--color-success-dark)', fontWeight: 800 }}>
                            {goalDynamics.htMatrix.leading.winRate}%
                          </span>
                          <span className="dynamics-stat-sub">Win Rate</span>
                        </>
                      ) : (
                        <span className="dynamics-stat-empty">No matches</span>
                      )}
                    </div>
                    {goalDynamics.htMatrix.leading.played > 0 && (
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.htMatrix.leading.wins}W – {goalDynamics.htMatrix.leading.draws}D – {goalDynamics.htMatrix.leading.losses}L ({goalDynamics.htMatrix.leading.played} {goalDynamics.htMatrix.leading.played === 1 ? 'game' : 'games'})
                      </div>
                    )}
                  </div>

                  <div className="ht-matrix-card" title="Full-time results in matches that were level at half-time">
                    <div className="dynamics-stat-label">Drawing at HT</div>
                    <div className="dynamics-stat-value">
                      {goalDynamics.htMatrix.drawing.played > 0 ? (
                        <>
                          <span style={{ color: '#d97706', fontWeight: 800 }}>
                            {goalDynamics.htMatrix.drawing.winRate}%
                          </span>
                          <span className="dynamics-stat-sub">Win Rate</span>
                        </>
                      ) : (
                        <span className="dynamics-stat-empty">No matches</span>
                      )}
                    </div>
                    {goalDynamics.htMatrix.drawing.played > 0 && (
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.htMatrix.drawing.wins}W – {goalDynamics.htMatrix.drawing.draws}D – {goalDynamics.htMatrix.drawing.losses}L ({goalDynamics.htMatrix.drawing.played} {goalDynamics.htMatrix.drawing.played === 1 ? 'game' : 'games'})
                      </div>
                    )}
                  </div>

                  <div className="ht-matrix-card" title="Full-time results in matches where the team trailed at half-time">
                    <div className="dynamics-stat-label">Trailing at HT</div>
                    <div className="dynamics-stat-value">
                      {goalDynamics.htMatrix.trailing.played > 0 ? (
                        <>
                          <span style={{ color: '#0891b2', fontWeight: 800 }}>
                            {goalDynamics.htMatrix.trailing.rescueRate}%
                          </span>
                          <span className="dynamics-stat-sub">Pts Rescued</span>
                        </>
                      ) : (
                        <span className="dynamics-stat-empty">No matches</span>
                      )}
                    </div>
                    {goalDynamics.htMatrix.trailing.played > 0 && (
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.htMatrix.trailing.wins}W – {goalDynamics.htMatrix.trailing.draws}D – {goalDynamics.htMatrix.trailing.losses}L ({goalDynamics.htMatrix.trailing.played} {goalDynamics.htMatrix.trailing.played === 1 ? 'game' : 'games'})
                      </div>
                    )}
                  </div>
                </div>

                {/* 1st Half vs 2nd Half Splits */}
                <div className="ht-split-grid">
                  <div className="ht-matrix-card">
                    <div className="flex-between mb-1">
                      <span className="dynamics-stat-label">1st Half</span>
                      <span style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: (goalDynamics.firstHalfGF - goalDynamics.firstHalfGA) > 0
                          ? 'var(--color-success-dark)'
                          : (goalDynamics.firstHalfGF - goalDynamics.firstHalfGA) < 0
                            ? 'var(--color-danger)'
                            : 'var(--color-text-muted)'
                      }}>
                        GD {(goalDynamics.firstHalfGF - goalDynamics.firstHalfGA) >= 0 ? `+${goalDynamics.firstHalfGF - goalDynamics.firstHalfGA}` : (goalDynamics.firstHalfGF - goalDynamics.firstHalfGA)}
                      </span>
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--color-text-main)' }}>
                      {goalDynamics.firstHalfGF} GF <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>·</span> {goalDynamics.firstHalfGA} GA
                    </div>
                    {showShotPitchMap && goalDynamics.shots1H.total > 0 && (
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.shots1H.total} {goalDynamics.shots1H.total === 1 ? 'shot' : 'shots'} · {goalDynamics.shots1H.accuracyPct}% on target
                        {goalDynamics.shots1H.mappedCount > 0 ? ` · ${goalDynamics.shots1H.totalXG.toFixed(2)} xG` : ''}
                      </div>
                    )}
                  </div>

                  <div className="ht-matrix-card">
                    <div className="flex-between mb-1">
                      <span className="dynamics-stat-label">2nd Half</span>
                      <span style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: (goalDynamics.secondHalfGF - goalDynamics.secondHalfGA) > 0
                          ? 'var(--color-success-dark)'
                          : (goalDynamics.secondHalfGF - goalDynamics.secondHalfGA) < 0
                            ? 'var(--color-danger)'
                            : 'var(--color-text-muted)'
                      }}>
                        GD {(goalDynamics.secondHalfGF - goalDynamics.secondHalfGA) >= 0 ? `+${goalDynamics.secondHalfGF - goalDynamics.secondHalfGA}` : (goalDynamics.secondHalfGF - goalDynamics.secondHalfGA)}
                      </span>
                    </div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--color-text-main)' }}>
                      {goalDynamics.secondHalfGF} GF <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>·</span> {goalDynamics.secondHalfGA} GA
                    </div>
                    {showShotPitchMap && goalDynamics.shots2H.total > 0 && (
                      <div className="dynamics-stat-footnote">
                        {goalDynamics.shots2H.total} {goalDynamics.shots2H.total === 1 ? 'shot' : 'shots'} · {goalDynamics.shots2H.accuracyPct}% on target
                        {goalDynamics.shots2H.mappedCount > 0 ? ` · ${goalDynamics.shots2H.totalXG.toFixed(2)} xG` : ''}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Streaks & Momentum */}
            {goalDynamics.streaks.matchesCount > 0 && (
              <div className="dynamics-section mb-4">
                <h3 className="section-label mb-2">
                  Streaks &amp; Momentum
                </h3>
                <div className="streak-grid">
                  <div className="streak-box" title="Consecutive matches without a loss (wins or draws)">
                    <div className="dynamics-stat-label">Unbeaten Run</div>
                    <div className="dynamics-stat-value" style={{ color: 'var(--color-success-dark)' }}>
                      {goalDynamics.streaks.currentUnbeaten}
                      <span className="dynamics-stat-sub">current</span>
                    </div>
                    <div className="dynamics-stat-footnote">
                      Best: {goalDynamics.streaks.bestUnbeaten} {goalDynamics.streaks.bestUnbeaten === 1 ? 'game' : 'games'}
                    </div>
                  </div>

                  <div className="streak-box" title="Consecutive match victories">
                    <div className="dynamics-stat-label">Winning Streak</div>
                    <div className="dynamics-stat-value" style={{ color: 'var(--color-primary-dark)' }}>
                      {goalDynamics.streaks.currentWins}
                      <span className="dynamics-stat-sub">current</span>
                    </div>
                    <div className="dynamics-stat-footnote">
                      Best: {goalDynamics.streaks.bestWins} {goalDynamics.streaks.bestWins === 1 ? 'game' : 'games'}
                    </div>
                  </div>

                  <div className="streak-box" title="Consecutive matches scoring at least 1 goal">
                    <div className="dynamics-stat-label">Scoring Streak</div>
                    <div className="dynamics-stat-value" style={{ color: '#ea580c' }}>
                      {goalDynamics.streaks.currentScoring}
                      <span className="dynamics-stat-sub">current</span>
                    </div>
                    <div className="dynamics-stat-footnote">
                      Best: {goalDynamics.streaks.bestScoring} {goalDynamics.streaks.bestScoring === 1 ? 'game' : 'games'}
                    </div>
                  </div>

                  <div className="streak-box" title="Consecutive matches without conceding a goal">
                    <div className="dynamics-stat-label">Clean Sheet Run</div>
                    <div className="dynamics-stat-value" style={{ color: '#0891b2' }}>
                      {goalDynamics.streaks.currentCleanSheets}
                      <span className="dynamics-stat-sub">current</span>
                    </div>
                    <div className="dynamics-stat-footnote">
                      Best: {goalDynamics.streaks.bestCleanSheets} {goalDynamics.streaks.bestCleanSheets === 1 ? 'game' : 'games'}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Scoring Milestones */}
            <div className="milestones-section">
              <h3 className="section-label mb-2">
                Scoring Milestones
              </h3>

              <div className="milestones-grid">
                {/* Hat-Tricks */}
                <div className="milestone-box">
                  <div className="milestone-content">
                    <div className="milestone-title">Hat-Tricks (3+ Goals)</div>
                    <div className="milestone-value">
                      {milestones.totalHatTricks}
                    </div>
                    <div className="milestone-desc">
                      {milestones.hatTrickPlayers.length > 0
                        ? milestones.hatTrickPlayers.map((p) => `${p.name} (${p.count})`).join(', ')
                        : 'None recorded yet'}
                    </div>
                  </div>
                </div>

                {/* Braces */}
                <div className="milestone-box">
                  <div className="milestone-content">
                    <div className="milestone-title">Braces (2 Goals)</div>
                    <div className="milestone-value">
                      {milestones.totalBraces}
                    </div>
                    <div className="milestone-desc">
                      {milestones.bracePlayers.length > 0
                        ? milestones.bracePlayers.map((p) => `${p.name} (${p.count})`).join(', ')
                        : 'None recorded yet'}
                    </div>
                  </div>
                </div>

                {/* Single Match Record */}
                <div className="milestone-box">
                  <div className="milestone-content">
                    <div className="milestone-title">Match Scoring Record</div>
                    {milestones.maxSingleGameGoals > 0 ? (
                      <>
                        <div className="milestone-value" style={{ color: 'var(--color-stat-goals)' }}>
                          {milestones.maxSingleGameGoals} {milestones.maxSingleGameGoals === 1 ? 'Goal' : 'Goals'}
                        </div>
                        <div className="milestone-desc">
                          {milestones.recordPerformances.map((perf, i) => (
                            <span key={i}>
                              {perf.playerName} (vs {perf.opponent}){i < milestones.recordPerformances.length - 1 ? ', ' : ''}
                            </span>
                          ))}
                        </div>
                      </>
                    ) : (
                      <div className="milestone-desc" style={{ marginTop: '0.25rem' }}>No individual goals recorded</div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
          </>
        )}

        {/* Shots Tab: Shot Map & Breakdown */}
        {activeStatsTab === 'shots' && showShotPitchMap && (
          <>
        {/* Shot Map & Breakdown (Phase 1: Spatial Zones & Accuracy) */}
        {showShotPitchMap && (
          <div className="card shot-analytics-card">
            <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Crosshair size={18} color="#ea580c" />
                <div>
                  <h2 className="title-md" style={{ margin: 0 }}>Shot Map &amp; Breakdown</h2>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    {shotSummary.mappedCount} of {shotSummary.total} recorded shots mapped
                  </span>
                </div>
              </div>
              {hasActiveShotFilters && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
                  onClick={() => {
                    setShotFilterPlayer('ALL');
                    setShotFilterResult('ALL');
                    setShotFilterMatch('ALL');
                    setShotFilterPeriod('ALL');
                    setShotFilterZone('ALL');
                    setShotLogLimit(20);
                    setSelectedShot(null);
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>

            <div className={`shot-analytics-filters ${hasPeriodData ? 'has-four-cols' : ''}`}>
              <select
                className="input select"
                value={shotFilterPlayer}
                onChange={(e) => {
                  setShotFilterPlayer(e.target.value);
                  setShotLogLimit(20);
                  setSelectedShot(null);
                }}
                aria-label="Filter shots by player"
              >
                <option value="ALL">All Players</option>
                {statsSummary.playerList
                  .filter((p) => p.shotEventTotal > 0 || p.attempts > 0)
                  .sort((a, b) => b.shotEventTotal - a.shotEventTotal || a.name.localeCompare(b.name))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>

              <select
                className="input select"
                value={shotFilterResult}
                onChange={(e) => {
                  setShotFilterResult(e.target.value);
                  setShotLogLimit(20);
                  setSelectedShot(null);
                }}
                aria-label="Filter shots by outcome"
              >
                <option value="ALL">All Attempts</option>
                <option value="scored">Goals Only</option>
                <option value="on_target">On Target (Goals + Saved)</option>
                <option value="saved">Saved</option>
                <option value="missed">Missed (Off Target)</option>
                <option value="blocked">Blocked</option>
              </select>

              <select
                className="input select"
                value={shotFilterMatch}
                onChange={(e) => {
                  setShotFilterMatch(e.target.value);
                  setShotLogLimit(20);
                  setSelectedShot(null);
                }}
                aria-label="Filter shots by match"
              >
                <option value="ALL">All Matches</option>
                {filteredMatches.map((m) => {
                  const dateLabel = m.date && !Number.isNaN(new Date(m.date).getTime())
                    ? new Date(m.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                    : 'No date';
                  return (
                    <option key={m.id} value={m.id}>
                      vs {m.opponent || 'Opponent'} ({dateLabel})
                    </option>
                  );
                })}
              </select>

              {hasPeriodData && (
                <select
                  className="input select"
                  value={shotFilterPeriod}
                  onChange={(e) => {
                    setShotFilterPeriod(e.target.value);
                    setShotLogLimit(20);
                    setSelectedShot(null);
                  }}
                  aria-label="Filter shots by half"
                >
                  <option value="ALL">All Halves</option>
                  <option value="1H">1st Half</option>
                  <option value="2H">2nd Half</option>
                  <option value="ET">Extra Time</option>
                </select>
              )}
            </div>

            <div className={`shot-analytics-kpis ${shotFilterResult === 'ALL' ? 'is-three-cols' : ''}`}>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Shots</div>
                <div className="shot-kpi-value">{shotSummary.total}</div>
                <div className="shot-kpi-sub">{shotSummary.mappedCount} mapped</div>
              </div>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Goals</div>
                <div className="shot-kpi-value" style={{ color: '#16a34a' }}>{shotSummary.scored}</div>
                <div className="shot-kpi-sub" style={{ display: 'flex', flexDirection: 'column', gap: '0.08rem', marginTop: '0.15rem' }}>
                  <span>{shotSummary.saved} saved</span>
                  <span>{shotSummary.missed} missed</span>
                  <span>{shotSummary.blocked} blocked</span>
                </div>
              </div>
              {shotFilterResult === 'ALL' && (
                <div className="shot-kpi-box">
                  <div className="shot-kpi-label">On Target</div>
                  <div className="shot-kpi-value" style={{ color: '#0891b2' }}>
                    {shotSummary.total > 0 ? `${shotSummary.accuracyPct}%` : '—'}
                  </div>
                  <div className="shot-kpi-sub">{shotSummary.onTarget} on target</div>
                </div>
              )}
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Inside Box %</div>
                <div className="shot-kpi-value" style={{ color: '#ea580c' }}>
                  {shotSummary.insideBoxPct !== null ? `${shotSummary.insideBoxPct}%` : '—'}
                </div>
                <div className="shot-kpi-sub">
                  {shotSummary.insideBoxCount} in · {shotSummary.outsideBoxCount} out
                </div>
              </div>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Expected Goals (xG)</div>
                <div className="shot-kpi-value" style={{ color: '#7c3aed' }}>
                  {shotSummary.totalXG !== null ? shotSummary.totalXG.toFixed(2) : '—'}
                </div>
                <div className="shot-kpi-sub">
                  {shotSummary.xgPerShot !== null ? `${shotSummary.xgPerShot.toFixed(2)} xG/shot` : 'Needs mapped shots'}
                </div>
              </div>
              {shotFilterResult === 'ALL' && (
                <div className="shot-kpi-box">
                  <div className="shot-kpi-label">G − xG</div>
                  <div
                    className="shot-kpi-value"
                    style={{
                      color: shotSummary.xgDiff === null
                        ? 'var(--color-text-main)'
                        : shotSummary.xgDiff >= 0
                          ? '#16a34a'
                          : '#d97706'
                    }}
                  >
                    {shotSummary.xgDiff !== null
                      ? `${shotSummary.xgDiff >= 0 ? '+' : ''}${shotSummary.xgDiff.toFixed(2)}`
                      : '—'}
                  </div>
                  <div className="shot-kpi-sub">
                    {shotSummary.mappedScored} goals on {shotSummary.mappedCount} mapped
                  </div>
                </div>
              )}
            </div>

            {zoneBarSummary.mappedCount > 0 && (
              <div className="shot-breakdown-panel">
              <div>
                <div className="flex-between mb-2">
                  <div className="shot-kpi-label">Shot Zones (Tap to filter)</div>
                  {shotFilterZone !== 'ALL' && (
                    <button
                      type="button"
                      className="period-from-here-btn"
                      onClick={() => setShotFilterZone('ALL')}
                    >
                      Clear zone
                    </button>
                  )}
                </div>
                {zoneBarSummary.mappedCount === 0 ? (
                  <div className="dynamics-stat-empty">No mapped shot coordinates yet</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {Object.entries(ZONE_LABELS).map(([key, label]) => {
                      const z = zoneBarSummary.zones[key] || { total: 0, scored: 0 };
                      const pct = Math.round((z.total / zoneBarSummary.mappedCount) * 100);
                      const isZoneActive = shotFilterZone === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={z.total === 0 && !isZoneActive}
                          className={`shot-zone-row is-clickable ${isZoneActive ? 'is-active' : ''}`}
                          style={z.total === 0 && !isZoneActive ? { opacity: 0.55, cursor: 'default' } : undefined}
                          onClick={() => {
                            if (z.total === 0 && !isZoneActive) return;
                            setShotFilterZone((prev) => (prev === key ? 'ALL' : key));
                            setShotLogLimit(20);
                            setSelectedShot(null);
                          }}
                        >
                          <div className="shot-zone-meta">
                            <span>{label}</span>
                            <span>{z.total} ({pct}%){z.scored > 0 ? ` · ${z.scored}G` : ''}</span>
                          </div>
                          <div className="shot-zone-track">
                            <div className="shot-zone-fill" style={{ width: `${pct}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="shot-kpi-label mb-2">Channels (Left / Center / Right)</div>
                {shotSummary.mappedCount === 0 ? (
                  <div className="dynamics-stat-empty">No mapped shot coordinates yet</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {[
                      { key: 'left', label: 'Left Channel' },
                      { key: 'center', label: 'Central' },
                      { key: 'right', label: 'Right Channel' }
                    ].map(({ key, label }) => {
                      const ch = shotSummary.channels[key] || { total: 0, scored: 0 };
                      const pct = Math.round((ch.total / shotSummary.mappedCount) * 100);
                      return (
                        <div key={key} className="shot-zone-row">
                          <div className="shot-zone-meta">
                            <span>{label}</span>
                            <span>{ch.total} ({pct}%){ch.scored > 0 ? ` · ${ch.scored}G` : ''}</span>
                          </div>
                          <div className="shot-zone-track">
                            <div className="shot-zone-fill" style={{ width: `${pct}%`, background: 'linear-gradient(90deg, #0891b2 0%, #06b6d4 100%)' }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            )}

            {shotSummary.mappedCount > 0 ? (
            <div className="shot-pitch-section">
              <div className="shot-mode-bar">
                <div className="shot-mode-toggle" role="group" aria-label="Pitch display mode">
                  {[
                    { id: 'pins', label: 'Pins' },
                    { id: 'heatmap', label: 'Heatmap' },
                    { id: 'zones', label: 'Zones' }
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={effectiveShotDisplayMode === m.id ? 'active' : ''}
                      onClick={() => setShotDisplayModeOverride(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {!shotDisplayModeOverride && shotSummary.mappedCount > 30 && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    Auto Heatmap (&gt;30 shots)
                  </span>
                )}
              </div>

              <PitchShotMap
                readOnly
                allowFullScroll
                scaleByXG
                displayMode={effectiveShotDisplayMode}
                defaultScope="attacking"
                existingShots={filteredShots}
                selectedShotId={selectedShot?.id ?? null}
                onSelectShot={setSelectedShot}
              />
              {selectedShot && (
                <div className="shot-selected-pill">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <strong>{selectedShot.playerName}</strong>
                    <span className={`match-shot-badge ${selectedShot.result}`}>
                      {selectedShot.result === 'scored' ? '⚽ Goal' : selectedShot.result === 'saved' ? '🧤 Saved' : selectedShot.result === 'missed' ? '❌ Missed' : '🛡️ Blocked'}
                    </span>
                    {typeof selectedShot.xg === 'number' && <span>· xG {selectedShot.xg.toFixed(2)}</span>}
                    {selectedShot.zoneKey && <span>· {ZONE_LABELS[selectedShot.zoneKey]}</span>}
                    {selectedShot.period && <span>· {selectedShot.period}</span>}
                    <span>· vs {selectedShot.matchOpponent}</span>
                    {selectedShot.matchDateLabel && <span style={{ color: 'var(--color-text-muted)' }}>· {selectedShot.matchDateLabel}</span>}
                    {selectedShot.shotTimeLabel && <span style={{ color: 'var(--color-text-muted)' }}>· {selectedShot.shotTimeLabel}</span>}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    onClick={() => setSelectedShot(null)}
                    aria-label="Clear selected shot"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
            ) : (
              <div className="dynamics-stat-empty" style={{ textAlign: 'center', padding: '1rem', marginBottom: '0.5rem' }}>
                No mapped shot locations for the current selection.
              </div>
            )}

            {/* Paginated & Sortable Season Shot Log */}
            <div className="stats-shot-log-header">
              <div>
                <span className="shot-kpi-label">Shot Log</span>
                <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600, marginLeft: '0.45rem' }}>
                  Showing {visibleShotLog.length} of {sortedShotLog.length}
                </span>
              </div>
              <select
                className="timeline-period-select"
                value={shotLogSort}
                onChange={(e) => {
                  setShotLogSort(e.target.value);
                  setShotLogLimit(20);
                }}
                aria-label="Sort shot log"
              >
                <option value="newest">Newest First</option>
                <option value="highest_xg">Highest xG</option>
                <option value="oldest">Oldest First</option>
              </select>
            </div>

            {visibleShotLog.length === 0 ? (
              <div className="dynamics-stat-empty" style={{ textAlign: 'center', padding: '1rem' }}>
                No shots match the selected filters.
              </div>
            ) : (
              <>
                <div className="match-shot-list">
                  {visibleShotLog.map((shot, idx) => {
                    const isSelected = selectedShot?.id === shot.id;
                    return (
                      <button
                        key={shot.id || idx}
                        type="button"
                        className={`match-shot-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedShot((prev) => (prev?.id === shot.id ? null : shot))}
                      >
                        <span className={`match-shot-badge ${shot.result}`}>
                          {shot.result === 'scored' ? '⚽ Goal' : shot.result === 'saved' ? '🧤 Saved' : shot.result === 'missed' ? '❌ Missed' : '🛡️ Blocked'}
                        </span>
                        <div className="match-shot-main">
                          <span className="match-shot-player">
                            {shot.playerName}
                            <span style={{ fontWeight: 500, color: 'var(--color-text-muted)' }}> · vs {shot.matchOpponent}</span>
                          </span>
                          <span className="match-shot-meta">
                            {shot.mapped ? (
                              <>
                                {shot.zoneKey ? ZONE_LABELS[shot.zoneKey] : 'Mapped'}
                                {typeof shot.xg === 'number' ? ` · xG ${shot.xg.toFixed(2)}` : ''}
                              </>
                            ) : (
                              'No location recorded'
                            )}
                            {shot.period ? ` · ${shot.period}` : ''}
                            {shot.matchDateLabel ? ` · ${shot.matchDateLabel}` : ''}
                            {shot.shotTimeLabel ? ` · ${shot.shotTimeLabel}` : ''}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                {sortedShotLog.length > visibleShotLog.length && (
                  <button
                    type="button"
                    className="shot-load-more-btn"
                    onClick={() => setShotLogLimit((prev) => prev + 20)}
                  >
                    Show 20 More ({sortedShotLog.length - visibleShotLog.length} remaining)
                  </button>
                )}
              </>
            )}
          </div>
        )}
          </>
        )}

        {/* Squad Tab: Full Player Breakdown Table */}
        {activeStatsTab === 'squad' && (
          <>
        {/* Full Player Breakdown Table */}
        <div className="card mt-4" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="flex-between" style={{ padding: '1rem', borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h2 className="title-md" style={{ margin: 0 }}>
                Squad Breakdown
              </h2>
              {zeroAppsCount > 0 && (
                <span className="badge-form-count">
                  {showAllSquadPlayers
                    ? `All ${sortedPlayers.length}`
                    : `${activeSquadPlayers.length} Played`}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {zeroAppsCount > 0 && (
                <button
                  type="button"
                  className="btn-form-expand"
                  style={{ padding: '0.25rem 0.65rem', fontSize: '0.72rem' }}
                  onClick={() => setShowAllSquadPlayers((prev) => !prev)}
                >
                  {showAllSquadPlayers ? `Hide 0 Apps (${zeroAppsCount})` : `Show All (${sortedPlayers.length})`}
                </button>
              )}

              <div className="table-mode-toggle">
                <button
                  type="button"
                  className={`btn-table-mode ${tableMode === 'totals' ? 'active' : ''}`}
                  onClick={() => setTableMode('totals')}
                >
                  Totals
                </button>
                <button
                  type="button"
                  className={`btn-table-mode ${tableMode === 'per_game' ? 'active' : ''}`}
                  onClick={() => setTableMode('per_game')}
                >
                  Per Game
                </button>
              </div>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="stats-table">
              <thead>
                <tr>
                  <th onClick={() => handleSort('name')} style={{ cursor: 'pointer' }}>
                    <div style={{ display: 'flex', alignItems: 'center' }}>
                      Player {renderSortIndicator('name')}
                    </div>
                  </th>
                  {!teamInfo.hide_positions && (
                    <th onClick={() => handleSort('position')} style={{ cursor: 'pointer' }}>
                      <div style={{ display: 'flex', alignItems: 'center' }}>
                        Pos {renderSortIndicator('position')}
                      </div>
                    </th>
                  )}
                  <th onClick={() => handleSort('appearances')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Appearances: Total matches played">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      Apps {renderSortIndicator('appearances')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('goals')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Goals scored per match played' : 'Total goals scored'}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {tableMode === 'per_game' ? 'G/G' : 'Goals'} {renderSortIndicator('goals')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('assists')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Goal assists per match played' : 'Total goal assists'}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {tableMode === 'per_game' ? 'A/G' : 'Asts'} {renderSortIndicator('assists')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('ga')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Goal involvements (Goals + Assists) per match played' : 'Total goal involvements (Goals + Assists)'}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {tableMode === 'per_game' ? 'G+A/G' : 'G+A'} {renderSortIndicator('ga')}
                    </div>
                  </th>
                  {showEfficiencyRating && (
                    <th onClick={() => handleSort('efficiency')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Efficiency / Match Involvement: % of games played with at least 1 goal or assist">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {tableMode === 'per_game' ? 'Eff' : 'Involv'} {renderSortIndicator('efficiency')}
                      </div>
                    </th>
                  )}
                  <th onClick={() => handleSort('saves')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Goalkeeper saves per match played' : 'Total goalkeeper saves'}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {tableMode === 'per_game' ? 'Saves/G' : 'Saves'} {renderSortIndicator('saves')}
                    </div>
                  </th>
                  <th onClick={() => handleSort('savePct')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Goalkeeper Save %: Saves / (Saves + Goals Conceded as GK)">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                      Sv% {renderSortIndicator('savePct')}
                    </div>
                  </th>
                  {showDC && (
                    <th onClick={() => handleSort('dc')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Defensive contributions (tackles, interceptions, clearances) per match played' : 'Total defensive contributions (tackles, interceptions, clearances)'}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {tableMode === 'per_game' ? 'DC/G' : 'DC'} {renderSortIndicator('dc')}
                      </div>
                    </th>
                  )}
                  <th onClick={() => handleSort('cleanSheets')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Clean sheets: Matches played as goalkeeper with 0 goals conceded">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                      CS {renderSortIndicator('cleanSheets')}
                    </div>
                  </th>
                  {showAttempts && (
                    <>
                      <th onClick={() => handleSort('attempts')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Attempts at goal per match played' : 'Total attempts at goal (shots)'}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          {tableMode === 'per_game' ? 'Att/G' : 'Att'} {renderSortIndicator('attempts')}
                        </div>
                      </th>
                      <th onClick={() => handleSort('conversion')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Shot Conversion % (Goals in attempt games / Total attempts)">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          Conv {renderSortIndicator('conversion')}
                        </div>
                      </th>
                      {showShotPitchMap && (
                        <>
                          <th onClick={() => handleSort('accuracy')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Shot Accuracy % (Goals + Saved / Recorded shot events)">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                              On Tgt% {renderSortIndicator('accuracy')}
                            </div>
                          </th>
                          <th onClick={() => handleSort('boxPct')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Percentage of mapped shots taken inside the 18-yard box">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                              Box% {renderSortIndicator('boxPct')}
                            </div>
                          </th>
                          <th onClick={() => handleSort('xg')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Expected Goals (xG) from mapped shot positions">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                              xG {renderSortIndicator('xg')}
                            </div>
                          </th>
                          <th onClick={() => handleSort('xgDiff')} style={{ cursor: 'pointer', textAlign: 'center' }} title="Goals minus Expected Goals (G - xG) on mapped shots">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                              G−xG {renderSortIndicator('xgDiff')}
                            </div>
                          </th>
                        </>
                      )}
                    </>
                  )}
                  {showPerformancePoints && (
                    <th onClick={() => handleSort('points')} style={{ cursor: 'pointer', textAlign: 'center' }} title={tableMode === 'per_game' ? 'Performance points per match played' : 'Performance points: Weighted match impact score'}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        {tableMode === 'per_game' ? 'Pts/G' : 'Pts'} {renderSortIndicator('points')}
                      </div>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {displayedSquadPlayers.map((p) => {
                  const goalsDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.gPerGame.toFixed(2) : '-') : p.goals;
                  const attemptsDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.attemptsPerGame.toFixed(2) : '-') : p.attempts;
                  const assistsDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.aPerGame.toFixed(2) : '-') : p.assists;
                  const gaDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.gaPerGame.toFixed(2) : '-') : (p.goals + p.assists);
                  const savesDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.savesPerGame.toFixed(2) : '-') : p.saves;
                  const dcDisplay = tableMode === 'per_game' ? (p.appearances > 0 ? p.dcPerGame.toFixed(2) : '-') : p.dc;
                  const hasGoals = (tableMode === 'per_game' ? p.gPerGame : p.goals) > 0;
                  const hasAttempts = (tableMode === 'per_game' ? p.attemptsPerGame : p.attempts) > 0;
                  const hasAssists = (tableMode === 'per_game' ? p.aPerGame : p.assists) > 0;
                  const hasSaves = (tableMode === 'per_game' ? p.savesPerGame : p.saves) > 0;
                  const hasDC = (tableMode === 'per_game' ? p.dcPerGame : p.dc) > 0;

                  return (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>{p.name}</td>
                      {!teamInfo.hide_positions && (
                        <td>
                          <span className="badge-pos">{p.position}</span>
                        </td>
                      )}
                      <td style={{ textAlign: 'center' }}>{p.appearances}</td>
                      <td style={{ textAlign: 'center', fontWeight: hasGoals ? 700 : 400, color: hasGoals ? 'var(--color-stat-goals)' : 'inherit' }}>
                        {goalsDisplay}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: hasAssists ? 700 : 400, color: hasAssists ? 'var(--color-secondary-dark)' : 'inherit' }}>
                        {assistsDisplay}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 800, color: sortField === 'ga' ? 'var(--color-stat-involvements)' : 'inherit' }}>
                        {gaDisplay}
                      </td>
                      {showEfficiencyRating && (
                        <td style={{ textAlign: 'center', fontWeight: p.consistencyRate > 0 ? 600 : 400, color: p.consistencyRate >= 50 ? 'var(--color-stat-involvements)' : 'inherit' }}>
                          {p.appearances > 0 ? `${p.consistencyRate}%` : '-'}
                          {p.appearances > 0 && (
                            <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                              ({p.gamesContributed}/{p.appearances})
                            </div>
                          )}
                        </td>
                      )}
                      <td style={{ textAlign: 'center', fontWeight: hasSaves ? 700 : 400, color: hasSaves ? 'var(--color-stat-saves)' : 'inherit' }}>
                        {savesDisplay}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: p.savePct !== null ? 700 : 400, color: p.savePct >= 70 ? 'var(--color-stat-saves)' : 'inherit' }}>
                        {p.savePct !== null ? `${p.savePct}%` : '-'}
                      </td>
                      {showDC && (
                        <td style={{ textAlign: 'center', fontWeight: hasDC ? 700 : 400, color: hasDC ? '#0891b2' : 'inherit' }}>
                          {dcDisplay}
                        </td>
                      )}
                      <td style={{ textAlign: 'center', fontWeight: p.cleanSheets > 0 ? 700 : 400, color: p.cleanSheets > 0 ? 'var(--color-stat-clean-sheets)' : 'inherit' }}>
                        {p.cleanSheets}
                      </td>
                      {showAttempts && (
                        <>
                          <td style={{ textAlign: 'center', fontWeight: hasAttempts ? 700 : 400, color: hasAttempts ? '#ea580c' : 'inherit' }}>
                            {attemptsDisplay}
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: p.conversionRate > 0 ? 700 : 400, color: p.conversionRate >= 30 ? '#10b981' : 'inherit' }}>
                            {p.attempts > 0 ? `${p.conversionRate}%` : '-'}
                          </td>
                          {showShotPitchMap && (
                            <>
                              <td style={{ textAlign: 'center', fontWeight: p.shotAccuracyPct !== null ? 700 : 400, color: p.shotAccuracyPct >= 50 ? '#0891b2' : 'inherit' }}>
                                {p.shotAccuracyPct !== null ? `${p.shotAccuracyPct}%` : '-'}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: p.shotInsideBoxPct !== null ? 700 : 400 }}>
                                {p.shotInsideBoxPct !== null ? `${p.shotInsideBoxPct}%` : '-'}
                              </td>
                              <td style={{ textAlign: 'center', fontWeight: p.totalXG !== null ? 700 : 400, color: p.totalXG !== null ? '#7c3aed' : 'inherit' }}>
                                {p.totalXG !== null ? p.totalXG.toFixed(2) : '-'}
                              </td>
                              <td style={{
                                textAlign: 'center',
                                fontWeight: p.xgDiff !== null ? 700 : 400,
                                color: p.xgDiff === null ? 'inherit' : p.xgDiff >= 0 ? '#16a34a' : '#d97706'
                              }}>
                                {p.xgDiff !== null ? `${p.xgDiff >= 0 ? '+' : ''}${p.xgDiff.toFixed(2)}` : '-'}
                              </td>
                            </>
                          )}
                        </>
                      )}
                      {showPerformancePoints && (
                        <td style={{ textAlign: 'center', fontWeight: 800, color: '#10b981' }}>
                          {tableMode === 'per_game' ? p.pointsPerGame.toFixed(2) : p.performancePoints}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {displayedSquadPlayers.length === 0 && (
                  <tr>
                    <td colSpan={(teamInfo.hide_positions ? 8 : 9) + (showEfficiencyRating ? 1 : 0) + (showAttempts ? 2 : 0) + (showShotPitchMap ? 4 : 0) + (showDC ? 1 : 0) + (showPerformancePoints ? 1 : 0)} style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--color-text-muted)' }}>
                      {zeroAppsCount > 0
                        ? 'No players with appearances in the selected matches.'
                        : 'No squad stats available yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {zeroAppsCount > 0 && (
            <div style={{ textAlign: 'center', padding: '0.75rem 1rem', borderTop: '1px solid var(--color-border-light)' }}>
              <button
                type="button"
                className="btn-form-expand"
                onClick={() => setShowAllSquadPlayers((prev) => !prev)}
              >
                {showAllSquadPlayers ? (
                  <>
                    Hide Players with 0 Apps ({zeroAppsCount}) <ChevronUp size={15} />
                  </>
                ) : (
                  <>
                    Show All Squad ({sortedPlayers.length} Players) <ChevronDown size={15} />
                  </>
                )}
              </button>
            </div>
          )}
        </div>
          </>
        )}
      </div>

      {/* Expanded Leaderboard Modal */}
      {expandedLeaderboard && (
        <div
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem'
          }}
          onClick={() => setExpandedLeaderboard(null)}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '400px',
              maxHeight: '80vh',
              overflowY: 'auto',
              position: 'relative',
              backgroundColor: 'var(--color-bg-body)',
              margin: 0
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setExpandedLeaderboard(null)}
              style={{
                position: 'absolute',
                top: '1.25rem',
                right: '1.25rem',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--color-text-muted)',
                padding: '0.25rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '50%',
              }}
              onMouseOver={(e) => e.currentTarget.style.backgroundColor = 'var(--color-border-light)'}
              onMouseOut={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <X size={20} />
            </button>
            <h3 className="title-md mb-4 flex-row gap-2" style={{ textTransform: 'capitalize', paddingRight: '2rem' }}>
              {expandedLeaderboard === 'goals' && <><Target size={20} color="var(--color-stat-goals)" /> <span style={{ color: 'var(--color-stat-goals)' }}>Top Goals</span></>}
              {expandedLeaderboard === 'attempts' && <><Crosshair size={20} color="#ea580c" /> <span style={{ color: '#ea580c' }}>Top Attempts</span></>}
              {expandedLeaderboard === 'assists' && <><Award size={20} color="var(--color-stat-assists)" /> <span style={{ color: 'var(--color-stat-assists)' }}>Top Assists</span></>}
              {expandedLeaderboard === 'involvements' && <><Zap size={20} color="var(--color-stat-involvements)" /> <span style={{ color: 'var(--color-stat-involvements)' }}>Goal Involvements</span></>}
              {expandedLeaderboard === 'saves' && <><Shield size={20} color="var(--color-stat-saves)" /> <span style={{ color: 'var(--color-stat-saves)' }}>Top Saves</span></>}
              {expandedLeaderboard === 'dc' && <><ShieldCheck size={20} color="#0891b2" /> <span style={{ color: '#0891b2' }}>Defensive Contributions</span></>}
              {expandedLeaderboard === 'cleanSheets' && <><Shield size={20} color="var(--color-stat-clean-sheets)" /> <span style={{ color: 'var(--color-stat-clean-sheets)' }}>Top Clean Sheets</span></>}
              {expandedLeaderboard === 'combinations' && <><Heart size={20} color="var(--color-primary-dark)" /> <span style={{ color: 'var(--color-primary-dark)' }}>Top Combinations</span></>}
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {(() => {
                if (expandedLeaderboard === 'combinations') {
                  if (fullCombinations.length === 0) return <div className="empty-sub">No combinations yet</div>;
                  return fullCombinations.map((combo, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex', alignItems: 'center', gap: '0.75rem',
                        padding: '0.75rem 1rem',
                        borderBottom: '1px solid var(--color-border-light)'
                      }}
                    >
                      <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--color-text-muted)', width: '1.5rem' }}>
                        {idx + 1}.
                      </span>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-text-main)' }}>
                          {combo.scorerName}
                          <span style={{ fontWeight: 400, color: 'var(--color-text-muted)', margin: '0 0.4rem' }}>+</span>
                          {combo.assisterName}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                          {combo.count} linked {combo.count === 1 ? 'goal' : 'goals'} together
                        </div>
                      </div>
                      <div style={{
                        fontWeight: 800, fontSize: '1.25rem',
                        color: 'var(--color-text-main)',
                        background: 'var(--color-border-light)',
                        padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-lg)'
                      }}>
                        {combo.count}
                      </div>
                    </div>
                  ));
                }

                let list = [];
                let metric = '';
                let color = '';
                if (expandedLeaderboard === 'goals') { list = statsSummary.fullScorers.filter(p => p.goals > 0); metric = 'goals'; color = 'goals'; }
                else if (expandedLeaderboard === 'attempts') { list = statsSummary.fullAttempts.filter(p => p.attempts > 0); metric = 'attempts'; color = 'attempts'; }
                else if (expandedLeaderboard === 'assists') { list = statsSummary.fullAssists.filter(p => p.assists > 0); metric = 'assists'; color = 'assists'; }
                else if (expandedLeaderboard === 'involvements') { list = statsSummary.fullInvolvements.filter(p => (p.goals + p.assists) > 0); metric = 'involvements'; color = 'involvements'; }
                else if (expandedLeaderboard === 'saves') { list = statsSummary.fullSaves.filter(p => p.saves > 0); metric = 'saves'; color = 'saves'; }
                else if (expandedLeaderboard === 'dc') { list = statsSummary.fullDC.filter(p => p.dc > 0); metric = 'dc'; color = 'dc'; }
                else if (expandedLeaderboard === 'cleanSheets') { list = statsSummary.fullCleanSheets.filter(p => p.cleanSheets > 0); metric = 'cleanSheets'; color = 'cleanSheets'; }

                if (list.length === 0) return <div className="empty-sub">No stats recorded yet</div>;

                return list.map((p, idx) => (
                  <div key={p.id} className="leaderboard-row" style={{ padding: '0.75rem', borderBottom: '1px solid var(--color-border-light)', borderRadius: 0, marginBottom: 0 }}>
                    <span className="rank">{idx + 1}.</span>
                    <span className="p-name">{p.name}</span>
                    <span className={`p-score ${color}`}>
                      {metric === 'goals' ? p.goals :
                        metric === 'attempts' ? p.attempts :
                          metric === 'assists' ? p.assists :
                            metric === 'saves' ? p.saves :
                              metric === 'dc' ? p.dc :
                                metric === 'cleanSheets' ? p.cleanSheets :
                                  (p.goals + p.assists)}
                    </span>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
