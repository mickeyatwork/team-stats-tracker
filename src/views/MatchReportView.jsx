import { useState, useEffect, useRef } from 'react';
import { Target, Award, Shield, X, Check, ChevronDown, Clock, ArrowUp, ArrowDown, Trash2, Plus, Sparkles, HelpCircle, RotateCcw, Edit2, Crosshair, ShieldCheck, Star, Lock, Unlock, Tag } from 'lucide-react';
import TopNav from '../components/TopNav';
import ConfirmDialog from '../components/ConfirmDialog';
import PitchShotMap from '../components/PitchShotMap';
import GoalDetailsModal, { GoalDetailsFields, GoalDetailBadges } from '../components/GoalDetailsModal';
import SaveDetailsModal, { SaveDetailBadges } from '../components/SaveDetailsModal';
import DCDetailsModal, { DCDetailBadges } from '../components/DCDetailsModal';
import { hasAnyGoalDetails } from '../utils/goalDetails';
import { hasAnySaveDetails } from '../utils/saveDetails';
import { hasAnyDCDetails } from '../utils/dcDetails';
import { supabase } from '../supabaseClient';
import {
  buildTimelineDisplayItems,
  computeTimelineWithScores,
  isCupOrTournamentMatch,
  PERIOD_SHORT_LABELS,
  reorderTimelineEvents,
  generateMissingTimelineEvents,
  resolveMatchTimelineEvents,
  getLocalTimelineEvents,
  saveLocalTimelineEvents
} from '../utils/timelineUtils';
import { parseTournament } from '../utils/tournamentUtils';
import { FEATURE_KEYS, isFeatureEnabled, getPerformanceWeights } from '../utils/featureFlags';
import { getSavedMatchRoles, saveMatchRoleSelection } from '../utils/userPreferences';
import { queueOfflineMatchSnapshot, isOfflineId, markServerUnreachable } from '../utils/offlineSync';
import {
  calculateShotXG,
  classifyShotZone,
  hasShotCoordinates,
  summarizeShots,
  ZONE_LABELS
} from '../utils/shotAnalytics';

export default function MatchReportView({
  activeMatch,
  matches,
  setMatches,
  squad,
  teamInfo,
  setCurrentView,
  setActiveMatchId,
  allGoalEvents,
  setAllGoalEvents,
  allAttemptEvents = [],
  setAllAttemptEvents,
  allSaveEvents = [],
  setAllSaveEvents,
  allDCEvents = [],
  setAllDCEvents,
  returnToTournament,
  setReturnToTournament,
  setActiveTournamentName
}) {
  const [goalEvents, setGoalEvents] = useState(() => {
    if (!activeMatch?.id) return [];
    const fromProps = Array.isArray(allGoalEvents)
      ? allGoalEvents.filter((e) => String(e.match_id) === String(activeMatch.id))
      : [];
    if (fromProps.length > 0) return fromProps;
    return getLocalTimelineEvents(activeMatch.id);
  });
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [attemptEvents, setAttemptEvents] = useState(() => {
    if (!activeMatch?.id || !Array.isArray(allAttemptEvents)) return [];
    return allAttemptEvents.filter((e) => String(e.match_id) === String(activeMatch.id));
  });
  const [saveEvents, setSaveEvents] = useState(() => {
    if (!activeMatch?.id || !Array.isArray(allSaveEvents)) return [];
    return allSaveEvents.filter((e) => String(e.match_id) === String(activeMatch.id));
  });
  const [dcEvents, setDCEvents] = useState(() => {
    if (!activeMatch?.id || !Array.isArray(allDCEvents)) return [];
    return allDCEvents.filter((e) => String(e.match_id) === String(activeMatch.id));
  });
  const [editingSaveEvent, setEditingSaveEvent] = useState(null);
  const [editingDCEvent, setEditingDCEvent] = useState(null);
  const [shotFilterPlayer, setShotFilterPlayer] = useState('ALL');
  const [shotFilterResult, setShotFilterResult] = useState('ALL');
  const [selectedShotId, setSelectedShotId] = useState(null);
  const [shootoutEvents, setShootoutEvents] = useState([]);
  const [autoPopulating, setAutoPopulating] = useState(false);
  const reorderSaveTimerRef = useRef(null);
  
  // Linking / Editing assist
  const [linkingAssistEventId, setLinkingAssistEventId] = useState(null);

  // Assigning unassigned goal
  const [assigningGoalEvent, setAssigningGoalEvent] = useState(null);
  const [selectedScorerId, setSelectedScorerId] = useState('');

  // Add goal modal
  const [addGoalModalOpen, setAddGoalModalOpen] = useState(false);
  const [newGoalType, setNewGoalType] = useState('TEAM'); // 'TEAM' | 'OPPONENT'
  const [newGoalScorerId, setNewGoalScorerId] = useState('UNASSIGNED');
  const [newGoalAssisterId, setNewGoalAssisterId] = useState('');
  const [newGoalFinishType, setNewGoalFinishType] = useState(null);
  const [newGoalSource, setNewGoalSource] = useState(null);
  const [newGoalFinishStyle, setNewGoalFinishStyle] = useState(null);
  const [newGoalNote, setNewGoalNote] = useState('');

  // Editing goal details on an existing timeline goal
  const [editingGoalDetailsEvent, setEditingGoalDetailsEvent] = useState(null);

  // In-app Warning & Confirmation Dialog State
  const [dialogConfig, setDialogConfig] = useState(null);
  const [showPotmDialog, setShowPotmDialog] = useState(false);

  const showConfirmDialog = ({ title, message, type = 'warning', confirmText = 'Confirm', onConfirm }) => {
    setDialogConfig({
      isOpen: true,
      type,
      isAlert: false,
      title,
      message,
      confirmText,
      cancelText: 'Cancel',
      onConfirm: async () => {
        setDialogConfig(null);
        await onConfirm();
      },
      onCancel: () => setDialogConfig(null)
    });
  };

  const handleReopenTracker = async () => {
    if (activeMatch?.is_locked) return;
    setMatches((prev) => prev.map((m) => (m.id === activeMatch.id ? { ...m, status: 'active' } : m)));
    await supabase.from('matches').update({ status: 'active' }).eq('id', activeMatch.id);
    setCurrentView('match_tracker');
  };

  const setMatchLockedState = async (nextLocked) => {
    setMatches((prev) =>
      prev.map((m) => (m.id === activeMatch.id ? { ...m, is_locked: nextLocked } : m))
    );
    try {
      if (nextLocked) {
        localStorage.setItem(`match_locked_${activeMatch.id}`, 'true');
      } else {
        localStorage.removeItem(`match_locked_${activeMatch.id}`);
      }
    } catch {
      // ignore storage errors
    }
    if (!isOfflineId(activeMatch.id)) {
      try {
        await supabase.from('matches').update({ is_locked: nextLocked }).eq('id', activeMatch.id);
      } catch (err) {
        console.warn('Could not update match lock state:', err);
      }
    }
  };

  const handleUnlockMatch = () => {
    showConfirmDialog({
      title: 'Unlock Match?',
      message: `Unlocking vs ${activeMatch.opponent || 'Opposition'} will allow this match to be edited, re-opened, or deleted. Are you sure you want to unlock it?`,
      type: 'warning',
      confirmText: 'Unlock Match',
      onConfirm: async () => {
        await setMatchLockedState(false);
      }
    });
  };

  const togglePotm = async (playerId) => {
    if (!activeMatch?.id) return;
    const matchId = activeMatch.id;
    const roles = getSavedMatchRoles(matchId);
    const pStat = activeMatch.stats?.[playerId] || {};
    const currentIsPotm = pStat.is_potm ?? roles.potm.includes(playerId);
    const newVal = !currentIsPotm;

    const updatedStats = {
      ...activeMatch.stats,
      [playerId]: {
        ...pStat,
        is_potm: newVal
      }
    };
    const updatedMatch = { ...activeMatch, stats: updatedStats };

    if (setMatches) {
      setMatches((prev) => prev.map((m) => (m.id === matchId ? updatedMatch : m)));
    }

    const nextPotm = Object.keys(updatedStats).filter(
      (pid) => updatedStats[pid]?.is_potm ?? (pid !== playerId && roles.potm.includes(pid))
    );
    saveMatchRoleSelection(matchId, 'potm', nextPotm);

    if (isOfflineId(matchId) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      queueOfflineMatchSnapshot(updatedMatch, { goalEvents });
      return;
    }

    const payload = {
      match_id: matchId,
      player_id: playerId,
      goals: pStat.goals || 0,
      assists: pStat.assists || 0,
      saves: pStat.saves || 0,
      is_goalkeeper: pStat.is_goalkeeper || false,
      attempts: pStat.attempts || 0,
      defensive_contributions: pStat.defensive_contributions || 0,
      is_captain: pStat.is_captain ?? roles.captains.includes(playerId),
      is_potm: newVal
    };

    try {
      const { error } = await supabase.from('match_stats').upsert(payload, { onConflict: 'match_id,player_id' });
      if (error && !(error.message?.includes('column') || error.code === '42703' || error.code === 'PGRST204')) {
        markServerUnreachable(true);
        queueOfflineMatchSnapshot(updatedMatch, { goalEvents });
      }
    } catch {
      markServerUnreachable(true);
      queueOfflineMatchSnapshot(updatedMatch, { goalEvents });
    }
  };

  useEffect(() => {
    if (!activeMatch) return;
    const fetchGoalEvents = async () => {
      setLoadingEvents(true);
      const resolved = await resolveMatchTimelineEvents(supabase, activeMatch, [], allGoalEvents || []);
      setGoalEvents(resolved);
      if (setAllGoalEvents && activeMatch?.id) {
        setAllGoalEvents((prev) => {
          const others = (prev || []).filter((e) => String(e.match_id) !== String(activeMatch.id));
          return [...others, ...resolved];
        });
      }
      setLoadingEvents(false);
    };
    const fetchAttemptEvents = async () => {
      try {
        const { data, error } = await supabase
          .from('attempt_events')
          .select('*')
          .eq('match_id', activeMatch.id)
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data)) {
          setAttemptEvents(data);
          if (setAllAttemptEvents) {
            setAllAttemptEvents((prev) => {
              const others = (prev || []).filter((e) => String(e.match_id) !== String(activeMatch.id));
              return [...others, ...data];
            });
          }
        }
      } catch {
        // attempt_events table may not exist
      }
    };
    const fetchShootoutEvents = async () => {
      try {
        const { data, error } = await supabase
          .from('penalty_shootout_events')
          .select('*')
          .eq('match_id', activeMatch.id)
          .order('kick_order', { ascending: true })
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data)) {
          setShootoutEvents(data);
        } else {
          setShootoutEvents([]);
        }
      } catch {
        setShootoutEvents([]);
      }
    };
    const fetchSaveAndDCEvents = async () => {
      const matchIdStr = String(activeMatch.id);
      try {
        const { data, error } = await supabase
          .from('save_events')
          .select('*')
          .eq('match_id', matchIdStr)
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) {
          setSaveEvents(data);
          if (setAllSaveEvents) {
            setAllSaveEvents((prev) => {
              const others = (prev || []).filter((e) => String(e.match_id) !== matchIdStr);
              return [...others, ...data];
            });
          }
        } else {
          try {
            const cached = JSON.parse(localStorage.getItem(`match_save_events_${activeMatch.id}`) || '[]');
            if (Array.isArray(cached) && cached.length > 0) setSaveEvents(cached);
          } catch {
            // ignore
          }
        }
      } catch {
        // save_events table may not exist
      }
      try {
        const { data, error } = await supabase
          .from('dc_events')
          .select('*')
          .eq('match_id', matchIdStr)
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) {
          setDCEvents(data);
          if (setAllDCEvents) {
            setAllDCEvents((prev) => {
              const others = (prev || []).filter((e) => String(e.match_id) !== matchIdStr);
              return [...others, ...data];
            });
          }
        } else {
          try {
            const cached = JSON.parse(localStorage.getItem(`match_dc_events_${activeMatch.id}`) || '[]');
            if (Array.isArray(cached) && cached.length > 0) setDCEvents(cached);
          } catch {
            // ignore
          }
        }
      } catch {
        // dc_events table may not exist
      }
    };
    setShotFilterPlayer('ALL');
    setShotFilterResult('ALL');
    setSelectedShotId(null);
    fetchGoalEvents();
    fetchAttemptEvents();
    fetchShootoutEvents();
    fetchSaveAndDCEvents();
  }, [activeMatch?.id]);

  if (!activeMatch) return null;

  const showAttempts = isFeatureEnabled(teamInfo, FEATURE_KEYS.ATTEMPTS);
  const showShotPitchMap = showAttempts && isFeatureEnabled(teamInfo, FEATURE_KEYS.SHOT_PITCH_MAP);
  const showDC = isFeatureEnabled(teamInfo, FEATURE_KEYS.DEFENSIVE_CONTRIBUTIONS);
  const showPerformancePoints = isFeatureEnabled(teamInfo, FEATURE_KEYS.PERFORMANCE_POINTS);
  const showPotm = isFeatureEnabled(teamInfo, FEATURE_KEYS.PLAYER_OF_THE_MATCH);
  const showCaptain = isFeatureEnabled(teamInfo, FEATURE_KEYS.CAPTAIN);
  const showGoalDetails = isFeatureEnabled(teamInfo, FEATURE_KEYS.GOAL_DETAILS);
  const showConcededGoalDetails = isFeatureEnabled(teamInfo, FEATURE_KEYS.CONCEDED_GOAL_DETAILS);
  const showSaveDetails = isFeatureEnabled(teamInfo, FEATURE_KEYS.SAVE_DETAILS);
  const showDCDetails = showDC && isFeatureEnabled(teamInfo, FEATURE_KEYS.DC_DETAILS);
  const showDCHighlights = showDCDetails && isFeatureEnabled(teamInfo, FEATURE_KEYS.DC_HIGHLIGHTS);
  const perfWeights = getPerformanceWeights(teamInfo);
  const isCleanSheet = activeMatch.opponent_goals === 0 && !activeMatch.hide_score;
  const savedRoles = getSavedMatchRoles(activeMatch.id);

  const playersInMatch = activeMatch.stats
    ? Object.keys(activeMatch.stats)
        .map((pid) => {
          const pInfo = squad.find((s) => s.id === pid);
          const pStat = activeMatch.stats[pid] || {};
          const csPoints = (pStat.is_goalkeeper && isCleanSheet) ? perfWeights.cleanSheet : 0;
          const matchPoints = Number((
            ((pStat.goals || 0) * perfWeights.goal) +
            ((pStat.assists || 0) * perfWeights.assist) +
            csPoints +
            ((pStat.saves || 0) * perfWeights.save) +
            ((pStat.defensive_contributions || 0) * perfWeights.defcon)
          ).toFixed(1));

          return {
            id: pid,
            name: pInfo ? pInfo.name : 'Unknown Player',
            position: pInfo ? pInfo.position : '',
            goals: pStat.goals || 0,
            assists: pStat.assists || 0,
            saves: pStat.saves || 0,
            attempts: pStat.attempts || 0,
            defensive_contributions: pStat.defensive_contributions || 0,
            is_goalkeeper: pStat.is_goalkeeper || false,
            is_captain: pStat.is_captain ?? savedRoles.captains.includes(pid),
            is_potm: pStat.is_potm ?? savedRoles.potm.includes(pid),
            matchPoints
          };
        })
        .sort((a, b) => {
          const gaA = a.goals + a.assists;
          const gaB = b.goals + b.assists;
          if (gaA !== gaB) return gaB - gaA;
          return a.name.localeCompare(b.name);
        })
    : [];

  const totalGoals = playersInMatch.reduce((sum, p) => sum + p.goals, 0);
  const totalAssists = playersInMatch.reduce((sum, p) => sum + p.assists, 0);
  const totalSaves = playersInMatch.reduce((sum, p) => sum + p.saves, 0);
  const totalAttempts = playersInMatch.reduce((sum, p) => sum + p.attempts, 0);
  const totalDC = playersInMatch.reduce((sum, p) => sum + p.defensive_contributions, 0);
  const totalMatchPoints = playersInMatch.reduce((sum, p) => sum + p.matchPoints, 0);
  const potmPlayers = playersInMatch.filter((p) => p.is_potm);
  const mostInfluentialPlayer = showPerformancePoints && playersInMatch.length > 0 && Math.max(...playersInMatch.map((p) => p.matchPoints)) > 0
    ? [...playersInMatch].sort((a, b) => b.matchPoints - a.matchPoints || b.goals - a.goals)[0]
    : null;

  const isWin = activeMatch.team_goals > activeMatch.opponent_goals;
  const isLoss = activeMatch.team_goals < activeMatch.opponent_goals;

  const matchVariant = activeMatch.match_variant || '7-a-side';
  const enrichedShots = [...attemptEvents]
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
    .map((evt, idx) => {
      const shooter = squad.find((p) => String(p.id) === String(evt.player_id));
      const mapped = hasShotCoordinates(evt);
      const xg = mapped ? calculateShotXG(evt.pitch_x, evt.pitch_y, matchVariant) : null;
      const zoneKey = mapped ? classifyShotZone(evt.pitch_x, evt.pitch_y) : null;
      let timeLabel = '';
      if (evt.created_at) {
        const dt = new Date(evt.created_at);
        if (!Number.isNaN(dt.getTime())) {
          timeLabel = dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        }
      }
      return {
        ...evt,
        shotNumber: idx + 1,
        playerName: shooter ? shooter.name : 'Unknown Player',
        xg,
        zoneKey,
        mapped,
        timeLabel,
        match_variant: matchVariant
      };
    });

  const shotPlayerCounts = enrichedShots.reduce((acc, s) => {
    const pid = String(s.player_id || '');
    if (!pid) return acc;
    if (!acc[pid]) acc[pid] = { id: s.player_id, name: s.playerName, count: 0 };
    acc[pid].count += 1;
    return acc;
  }, {});
  const shotPlayersList = Object.values(shotPlayerCounts).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  );

  const filteredMatchShots = enrichedShots.filter((s) => {
    if (shotFilterPlayer !== 'ALL' && String(s.player_id) !== String(shotFilterPlayer)) return false;
    if (shotFilterResult === 'on_target') {
      return s.result === 'scored' || s.result === 'saved';
    }
    if (shotFilterResult !== 'ALL' && s.result !== shotFilterResult) return false;
    return true;
  });

  const matchShotSummary = summarizeShots(filteredMatchShots);
  const selectedShot = filteredMatchShots.find((s) => s.id === selectedShotId) || null;

  const SHOT_RESULT_META = {
    scored: { label: 'Goal', icon: '⚽' },
    saved: { label: 'Saved', icon: '🧤' },
    missed: { label: 'Missed', icon: '❌' },
    blocked: { label: 'Blocked', icon: '🛡️' }
  };
  const resultClass = isWin ? 'score-win' : isLoss ? 'score-loss' : 'score-draw';

  const isFinished = activeMatch.status === 'finished';

  const expectedTotalGoals = (activeMatch.team_goals || 0) + (activeMatch.opponent_goals || 0);
  const hasMissingGoals = goalEvents.length < expectedTotalGoals;

  const timelineItems = computeTimelineWithScores(goalEvents, activeMatch.opponent, squad);
  const timelineDisplayItems = buildTimelineDisplayItems(timelineItems);
  const allowedPeriods = isCupOrTournamentMatch(activeMatch) ? ['1H', '2H', 'ET1', 'ET2'] : ['1H', '2H'];
  const shootoutTeamGoals = shootoutEvents.filter((k) => k.side === 'team' && k.result === 'scored').length;
  const shootoutOppGoals = shootoutEvents.filter((k) => k.side === 'opponent' && k.result === 'scored').length;

  const handleChangeGoalPeriod = async (eventId, nextPeriod) => {
    const normalized = nextPeriod || null;
    const nextEvents = goalEvents.map((e) =>
      e.id === eventId ? { ...e, period: normalized } : e
    );
    setGoalEvents(nextEvents);
    saveLocalTimelineEvents(activeMatch.id, nextEvents);
    if (setAllGoalEvents) {
      setAllGoalEvents((prev) =>
        (prev || []).map((e) => (e.id === eventId ? { ...e, period: normalized } : e))
      );
    }
    if (!String(eventId).startsWith('local-') && !String(eventId).startsWith('synthetic-')) {
      try {
        await supabase.from('goal_events').update({ period: normalized }).eq('id', eventId);
      } catch (err) {
        console.warn('Could not update goal_event period:', err);
      }
    }
  };

  const saveReorderedEventsToDb = (eventsToSave) => {
    if (reorderSaveTimerRef.current) {
      clearTimeout(reorderSaveTimerRef.current);
    }
    reorderSaveTimerRef.current = setTimeout(async () => {
      for (let i = 0; i < eventsToSave.length; i++) {
        await supabase
          .from('goal_events')
          .update({ created_at: eventsToSave[i].created_at })
          .eq('id', eventsToSave[i].id);
      }
    }, 350);
  };

  // Reorder timeline events
  const handleMoveGoal = (fromIndex, toIndex) => {
    if (isFinished || fromIndex === toIndex) return;
    setGoalEvents((prev) => {
      if (toIndex < 0 || toIndex >= prev.length) return prev;
      const reordered = reorderTimelineEvents(prev, fromIndex, toIndex, activeMatch.date);
      saveLocalTimelineEvents(activeMatch.id, reordered);
      if (setAllGoalEvents) {
        setAllGoalEvents((allPrev) => {
          const others = allPrev.filter((e) => e.match_id !== activeMatch.id);
          return [...others, ...reordered];
        });
      }
      saveReorderedEventsToDb(reordered);
      return reordered;
    });
  };

  // Auto-populate missing timeline events
  const handleAutoPopulateTimeline = async () => {
    setAutoPopulating(true);
    try {
      const missingEvents = generateMissingTimelineEvents(activeMatch, playersInMatch, goalEvents);
      if (missingEvents.length === 0) {
        setAutoPopulating(false);
        return;
      }
      const { data, error } = await supabase
        .from('goal_events')
        .insert(missingEvents)
        .select();

      const appended = (!error && data && data.length > 0)
        ? data
        : missingEvents.map((evt, idx) => ({
            ...evt,
            id: `synthetic-${activeMatch.id}-${goalEvents.length + idx + 1}`
          }));

      const combined = [...goalEvents, ...appended].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      setGoalEvents(combined);
      saveLocalTimelineEvents(activeMatch.id, combined);
      if (setAllGoalEvents) {
        setAllGoalEvents((prev) => {
          const others = prev.filter((e) => e.match_id !== activeMatch.id);
          return [...others, ...combined];
        });
      }
    } catch (err) {
      console.error('Failed to auto-populate timeline:', err);
    } finally {
      setAutoPopulating(false);
    }
  };

  // Reset timeline order so Team goals appear first and Opponent goals at end
  const handleResetTimelineOrder = () => {
    if (isFinished) return;
    showConfirmDialog({
      title: 'Reset Goal Timeline',
      message: 'Reset the goal timeline so all Team goals appear first and Opponent goals appear at the end? You can then move them into your desired order.',
      type: 'warning',
      confirmText: 'Reset Order',
      onConfirm: async () => {
        const teamGoalsList = goalEvents.filter((e) => e.scorer_id !== 'OPPONENT');
        const oppGoalsList = goalEvents.filter((e) => e.scorer_id === 'OPPONENT');
        const reordered = [...teamGoalsList, ...oppGoalsList];

        const validTimes = goalEvents
          .map((e) => (e.created_at ? new Date(e.created_at).getTime() : 0))
          .filter((t) => !isNaN(t) && t > 0);

        let startTimestamp = validTimes.length > 0 ? Math.min(...validTimes) : null;
        if (!startTimestamp) {
          if (activeMatch.date) {
            const d = new Date(activeMatch.date);
            d.setUTCHours(12, 0, 0, 0);
            startTimestamp = d.getTime();
          } else {
            startTimestamp = Date.now();
          }
        }

        const stamped = reordered.map((item, idx) => ({
          ...item,
          created_at: new Date(startTimestamp + idx * 10000).toISOString()
        }));

        setGoalEvents(stamped);
        if (setAllGoalEvents) {
          setAllGoalEvents((prev) => {
            const others = prev.filter((e) => e.match_id !== activeMatch.id);
            return [...others, ...stamped];
          });
        }

        for (let i = 0; i < stamped.length; i++) {
          await supabase
            .from('goal_events')
            .update({ created_at: stamped[i].created_at })
            .eq('id', stamped[i].id);
        }
      }
    });
  };

  // Assign or change assist
  const handleAssignAssist = async (eventId, newAssisterId) => {
    if (isFinished) return;
    const evt = goalEvents.find((e) => e.id === eventId);
    if (!evt) return;
    const oldAssisterId = evt.assister_id;
    if (oldAssisterId === newAssisterId) {
      setLinkingAssistEventId(null);
      return;
    }

    const updated = { ...evt, assister_id: newAssisterId || null };
    setGoalEvents((prev) => prev.map((e) => (e.id === eventId ? updated : e)));
    if (setAllGoalEvents) {
      setAllGoalEvents((prev) => prev.map((e) => (e.id === eventId ? updated : e)));
    }

    await supabase
      .from('goal_events')
      .update({ assister_id: newAssisterId || null })
      .eq('id', eventId);

    if (matches && setMatches) {
      setMatches((prev) =>
        prev.map((m) => {
          if (m.id !== activeMatch.id) return m;
          const newStats = { ...m.stats };
          if (oldAssisterId && newStats[oldAssisterId]) {
            newStats[oldAssisterId] = {
              ...newStats[oldAssisterId],
              assists: Math.max(0, (newStats[oldAssisterId].assists || 0) - 1)
            };
          }
          if (newAssisterId) {
            const current = newStats[newAssisterId] || { goals: 0, assists: 0, saves: 0, is_goalkeeper: false };
            newStats[newAssisterId] = {
              ...current,
              assists: (current.assists || 0) + 1
            };
          }
          return { ...m, stats: newStats };
        })
      );

      if (oldAssisterId) {
        const m = matches.find((x) => x.id === activeMatch.id);
        const oldSt = m?.stats[oldAssisterId];
        if (oldSt) {
          await supabase.from('match_stats').upsert(
            {
              match_id: activeMatch.id,
              player_id: oldAssisterId,
              goals: oldSt.goals || 0,
              assists: Math.max(0, (oldSt.assists || 0) - 1),
              saves: oldSt.saves || 0,
              is_goalkeeper: oldSt.is_goalkeeper || false
            },
            { onConflict: 'match_id,player_id' }
          );
        }
      }
      if (newAssisterId) {
        const m = matches.find((x) => x.id === activeMatch.id);
        const newSt = m?.stats[newAssisterId] || { goals: 0, assists: 0, saves: 0, is_goalkeeper: false };
        await supabase.from('match_stats').upsert(
          {
            match_id: activeMatch.id,
            player_id: newAssisterId,
            goals: newSt.goals || 0,
            assists: (newSt.assists || 0) + 1,
            saves: newSt.saves || 0,
            is_goalkeeper: newSt.is_goalkeeper || false
          },
          { onConflict: 'match_id,player_id' }
        );
      }
    }

    setLinkingAssistEventId(null);
  };

  // Assign unassigned goal
  const handleAssignScorer = async (assisterId) => {
    if (isFinished || !assigningGoalEvent || !selectedScorerId) return;
    const eventId = assigningGoalEvent.id;
    const scorerId = selectedScorerId;

    const updated = {
      ...assigningGoalEvent,
      scorer_id: scorerId,
      assister_id: assisterId || null
    };

    setGoalEvents((prev) => prev.map((e) => (e.id === eventId ? updated : e)));
    if (setAllGoalEvents) {
      setAllGoalEvents((prev) => prev.map((e) => (e.id === eventId ? updated : e)));
    }

    await supabase
      .from('goal_events')
      .update({ scorer_id: scorerId, assister_id: assisterId || null })
      .eq('id', eventId);

    if (matches && setMatches) {
      const m = matches.find((x) => x.id === activeMatch.id);
      if (m) {
        const newStats = { ...m.stats };
        const sStats = newStats[scorerId] || { goals: 0, assists: 0, saves: 0, is_goalkeeper: false };
        newStats[scorerId] = { ...sStats, goals: (sStats.goals || 0) + 1 };
        await supabase.from('match_stats').upsert(
          {
            match_id: activeMatch.id,
            player_id: scorerId,
            goals: (sStats.goals || 0) + 1,
            assists: sStats.assists || 0,
            saves: sStats.saves || 0,
            is_goalkeeper: sStats.is_goalkeeper || false
          },
          { onConflict: 'match_id,player_id' }
        );

        if (assisterId) {
          const aStats = newStats[assisterId] || { goals: 0, assists: 0, saves: 0, is_goalkeeper: false };
          newStats[assisterId] = { ...aStats, assists: (aStats.assists || 0) + 1 };
          await supabase.from('match_stats').upsert(
            {
              match_id: activeMatch.id,
              player_id: assisterId,
              goals: aStats.goals || 0,
              assists: (aStats.assists || 0) + 1,
              saves: aStats.saves || 0,
              is_goalkeeper: aStats.is_goalkeeper || false
            },
            { onConflict: 'match_id,player_id' }
          );
        }

        setMatches((prev) => prev.map((item) => (item.id === activeMatch.id ? { ...item, stats: newStats } : item)));
      }
    }

    setAssigningGoalEvent(null);
    setSelectedScorerId('');
  };

  // Delete goal event
  const handleDeleteGoal = (eventId) => {
    if (isFinished) return;
    const evt = goalEvents.find((e) => e.id === eventId);
    if (!evt) return;

    showConfirmDialog({
      title: 'Delete Goal',
      message: 'Delete this goal from the timeline? This will also decrement the match score and player stats.',
      type: 'danger',
      confirmText: 'Delete Goal',
      onConfirm: async () => {
        setGoalEvents((prev) => prev.filter((e) => e.id !== eventId));
        if (setAllGoalEvents) {
          setAllGoalEvents((prev) => prev.filter((e) => e.id !== eventId));
        }

        await supabase.from('goal_events').delete().eq('id', eventId);

        const isOpponent = evt.scorer_id === 'OPPONENT';
        const isUnassigned = evt.scorer_id === 'UNASSIGNED' || !evt.scorer_id;

        if (matches && setMatches) {
          const m = matches.find((x) => x.id === activeMatch.id);
          if (m) {
            if (isOpponent) {
              const newOppGoals = Math.max(0, (m.opponent_goals || 0) - 1);
              setMatches((prev) => prev.map((match) => (match.id === activeMatch.id ? { ...match, opponent_goals: newOppGoals } : match)));
              await supabase.from('matches').update({ opponent_goals: newOppGoals }).eq('id', activeMatch.id);
            } else {
              const newTeamGoals = Math.max(0, (m.team_goals || 0) - 1);
              const newStats = { ...m.stats };

              if (!isUnassigned && newStats[evt.scorer_id]) {
                const sStats = newStats[evt.scorer_id];
                const updatedGoals = Math.max(0, (sStats.goals || 0) - 1);
                const updatedAttempts = showAttempts ? Math.max(0, (sStats.attempts || 0) - 1) : (sStats.attempts || 0);
                newStats[evt.scorer_id] = { ...sStats, goals: updatedGoals, attempts: updatedAttempts };
                
                const payload = {
                  match_id: activeMatch.id,
                  player_id: evt.scorer_id,
                  goals: updatedGoals,
                  assists: sStats.assists || 0,
                  saves: sStats.saves || 0,
                  is_goalkeeper: sStats.is_goalkeeper || false,
                  attempts: updatedAttempts,
                  defensive_contributions: sStats.defensive_contributions || 0
                };
                let { error } = await supabase.from('match_stats').upsert(payload, { onConflict: 'match_id,player_id' });
                if (error && (error.message?.includes('column') || error.code === '42703')) {
                  await supabase.from('match_stats').upsert(
                    { match_id: activeMatch.id, player_id: evt.scorer_id, goals: updatedGoals, assists: sStats.assists || 0, saves: sStats.saves || 0, is_goalkeeper: sStats.is_goalkeeper || false },
                    { onConflict: 'match_id,player_id' }
                  );
                }
              }

              if (evt.assister_id && newStats[evt.assister_id]) {
                const aStats = newStats[evt.assister_id];
                const updatedAssists = Math.max(0, (aStats.assists || 0) - 1);
                newStats[evt.assister_id] = { ...aStats, assists: updatedAssists };
                await supabase.from('match_stats').upsert(
                  {
                    match_id: activeMatch.id,
                    player_id: evt.assister_id,
                    goals: aStats.goals || 0,
                    assists: updatedAssists,
                    saves: aStats.saves || 0,
                    is_goalkeeper: aStats.is_goalkeeper || false
                  },
                  { onConflict: 'match_id,player_id' }
                );
              }

              setMatches((prev) => prev.map((match) => (match.id === activeMatch.id ? { ...match, stats: newStats, team_goals: newTeamGoals } : match)));
              await supabase.from('matches').update({ team_goals: newTeamGoals }).eq('id', activeMatch.id);
            }
          }
        }
      }
    });
  };

  // Update Goal Details on an existing timeline goal
  const handleUpdateGoalDetails = async (eventId, details) => {
    if (isFinished) return;
    const cleanDetails = {
      finish_type: details.finish_type || null,
      goal_source: details.goal_source || null,
      finish_style: details.finish_style || null,
      goal_note: details.goal_note || null
    };

    setGoalEvents((prev) => {
      const next = prev.map((e) => (e.id === eventId ? { ...e, ...cleanDetails } : e));
      saveLocalTimelineEvents(activeMatch.id, next);
      return next;
    });
    if (setAllGoalEvents) {
      setAllGoalEvents((prev) => (prev || []).map((e) => (e.id === eventId ? { ...e, ...cleanDetails } : e)));
    }

    if (eventId && !String(eventId).startsWith('local-') && !String(eventId).startsWith('synthetic-') && !isOfflineId(activeMatch.id)) {
      try {
        const { error } = await supabase.from('goal_events').update(cleanDetails).eq('id', eventId);
        if (error && !(error.message?.includes('column') || error.code === '42703' || error.code === 'PGRST204')) {
          console.warn('Error updating goal details:', error);
        }
      } catch (err) {
        console.warn('Error updating goal details:', err);
      }
    }
    setEditingGoalDetailsEvent(null);
  };

  const handleUpdateSaveDetails = async (eventId, details) => {
    if (isFinished) return;
    const clean = { save_type: details.save_type || null, shot_situation: details.shot_situation || null };
    setSaveEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, ...clean } : e)));
    if (setAllSaveEvents) {
      setAllSaveEvents((prev) => (prev || []).map((e) => (e.id === eventId ? { ...e, ...clean } : e)));
    }
    if (eventId && !String(eventId).startsWith('local-') && !isOfflineId(activeMatch.id)) {
      try {
        await supabase.from('save_events').update(clean).eq('id', eventId);
      } catch (err) {
        console.warn('Error updating save details:', err);
      }
    }
    setEditingSaveEvent(null);
  };

  const handleUpdateDCDetails = async (eventId, details) => {
    if (isFinished) return;
    const clean = { dc_type: details.dc_type || null, dc_highlight: details.dc_highlight || null };
    setDCEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, ...clean } : e)));
    if (setAllDCEvents) {
      setAllDCEvents((prev) => (prev || []).map((e) => (e.id === eventId ? { ...e, ...clean } : e)));
    }
    if (eventId && !String(eventId).startsWith('local-') && !isOfflineId(activeMatch.id)) {
      try {
        await supabase.from('dc_events').update(clean).eq('id', eventId);
      } catch (err) {
        console.warn('Error updating DC details:', err);
      }
    }
    setEditingDCEvent(null);
  };

  // Add new goal
  const handleAddGoal = async () => {
    if (isFinished) return;
    const isOpponent = newGoalType === 'OPPONENT';
    const validTimes = goalEvents
      .map((e) => (e.created_at ? new Date(e.created_at).getTime() : 0))
      .filter((t) => !isNaN(t) && t > 0);

    let baseTime = validTimes.length > 0 ? Math.max(...validTimes) + 10000 : null;
    if (!baseTime) {
      if (activeMatch.date) {
        const d = new Date(activeMatch.date);
        if (!isNaN(d.getTime())) {
          d.setUTCHours(12, 0, 0, 0);
          baseTime = d.getTime();
        } else {
          baseTime = Date.now();
        }
      } else {
        baseTime = Date.now();
      }
    }
    const nextTime = new Date(baseTime).toISOString();

    const payload = {
      match_id: activeMatch.id,
      scorer_id: isOpponent ? 'OPPONENT' : (newGoalScorerId || 'UNASSIGNED'),
      assister_id: !isOpponent && newGoalAssisterId ? newGoalAssisterId : null,
      created_at: nextTime
    };
    if (!isOpponent && showGoalDetails) {
      if (newGoalFinishType) payload.finish_type = newGoalFinishType;
      if (newGoalSource) payload.goal_source = newGoalSource;
      if (newGoalFinishStyle) payload.finish_style = newGoalFinishStyle;
      if (newGoalNote?.trim()) payload.goal_note = newGoalNote.trim();
    } else if (isOpponent && showConcededGoalDetails) {
      if (newGoalSource) payload.goal_source = newGoalSource;
      if (newGoalNote?.trim()) payload.goal_note = newGoalNote.trim();
    }

    let { data: newEvt, error } = await supabase.from('goal_events').insert([payload]).select().single();
    if (error && (error.message?.includes('column') || error.code === '42703' || error.code === 'PGRST204')) {
      const fallbackPayload = {
        match_id: activeMatch.id,
        scorer_id: payload.scorer_id,
        assister_id: payload.assister_id,
        created_at: payload.created_at
      };
      const retry = await supabase.from('goal_events').insert([fallbackPayload]).select().single();
      newEvt = retry.data
        ? {
            ...retry.data,
            finish_type: payload.finish_type || null,
            goal_source: payload.goal_source || null,
            finish_style: payload.finish_style || null,
            goal_note: payload.goal_note || null
          }
        : null;
      error = retry.error;
    }
    if (error || !newEvt) {
      console.error('Error adding goal event:', error);
      return;
    }

    setGoalEvents((prev) => [...prev, newEvt]);
    if (setAllGoalEvents) setAllGoalEvents((prev) => [...prev, newEvt]);

    if (matches && setMatches) {
      const m = matches.find((x) => x.id === activeMatch.id);
      if (m) {
        if (isOpponent) {
          const newOppGoals = (m.opponent_goals || 0) + 1;
          setMatches((prev) => prev.map((match) => (match.id === activeMatch.id ? { ...match, opponent_goals: newOppGoals } : match)));
          await supabase.from('matches').update({ opponent_goals: newOppGoals }).eq('id', activeMatch.id);
        } else {
          const newTeamGoals = (m.team_goals || 0) + 1;
          const newStats = { ...m.stats };

          if (newGoalScorerId && newGoalScorerId !== 'UNASSIGNED') {
            const sStats = newStats[newGoalScorerId] || { goals: 0, assists: 0, saves: 0, attempts: 0, defensive_contributions: 0, is_goalkeeper: false };
            const updatedAttempts = showAttempts ? (sStats.attempts || 0) + 1 : (sStats.attempts || 0);
            newStats[newGoalScorerId] = { ...sStats, goals: (sStats.goals || 0) + 1, attempts: updatedAttempts };
            
            const payload = {
              match_id: activeMatch.id,
              player_id: newGoalScorerId,
              goals: (sStats.goals || 0) + 1,
              assists: sStats.assists || 0,
              saves: sStats.saves || 0,
              is_goalkeeper: sStats.is_goalkeeper || false,
              attempts: updatedAttempts,
              defensive_contributions: sStats.defensive_contributions || 0
            };
            let { error } = await supabase.from('match_stats').upsert(payload, { onConflict: 'match_id,player_id' });
            if (error && (error.message?.includes('column') || error.code === '42703')) {
              await supabase.from('match_stats').upsert(
                { match_id: activeMatch.id, player_id: newGoalScorerId, goals: (sStats.goals || 0) + 1, assists: sStats.assists || 0, saves: sStats.saves || 0, is_goalkeeper: sStats.is_goalkeeper || false },
                { onConflict: 'match_id,player_id' }
              );
            }
          }

          if (newGoalAssisterId) {
            const aStats = newStats[newGoalAssisterId] || { goals: 0, assists: 0, saves: 0, is_goalkeeper: false };
            newStats[newGoalAssisterId] = { ...aStats, assists: (aStats.assists || 0) + 1 };
            await supabase.from('match_stats').upsert(
              {
                match_id: activeMatch.id,
                player_id: newGoalAssisterId,
                goals: aStats.goals || 0,
                assists: (aStats.assists || 0) + 1,
                saves: aStats.saves || 0,
                is_goalkeeper: aStats.is_goalkeeper || false
              },
              { onConflict: 'match_id,player_id' }
            );
          }

          setMatches((prev) => prev.map((match) => (match.id === activeMatch.id ? { ...match, stats: newStats, team_goals: newTeamGoals } : match)));
          await supabase.from('matches').update({ team_goals: newTeamGoals }).eq('id', activeMatch.id);
        }
      }
    }

    setAddGoalModalOpen(false);
    setNewGoalScorerId('UNASSIGNED');
    setNewGoalAssisterId('');
    setNewGoalFinishType(null);
    setNewGoalSource(null);
    setNewGoalFinishStyle(null);
    setNewGoalNote('');
  };

  return (
    <div className="app-container app-view-report">
      <TopNav
        title="Match Report"
        onBack={() => {
          setActiveMatchId(null);
          const targetTourney = returnToTournament || (activeMatch?.competition === 'Tournament' && activeMatch?.tournament ? parseTournament(activeMatch.tournament).name : null);
          if (targetTourney) {
            if (setActiveTournamentName) setActiveTournamentName(targetTourney);
            if (setReturnToTournament) setReturnToTournament(targetTourney);
            setCurrentView('tournament');
          } else {
            setCurrentView('matches');
          }
        }}
      />

      <div className="view-container">
        {/* Score header */}
        <div className="card" style={{ marginBottom: '1.5rem', textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', marginBottom: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <div className="badge badge-blue" style={{ display: 'inline-flex' }}>
              {activeMatch.competition === 'Tournament'
                ? (() => {
                    const { name, round } = parseTournament(activeMatch.tournament);
                    return round ? `${name} (${round})` : name;
                  })()
                : activeMatch.competition || 'Friendly'}
            </div>
            {activeMatch.is_locked && (
              <span className="badge-locked">
                <Lock size={12} /> Locked
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '2rem' }}>
            <div style={{ flex: 1, textAlign: 'right', fontWeight: 600, fontSize: '1.25rem' }}>
              {teamInfo.name}
            </div>
            {!activeMatch.hide_score ? (
              <div className="match-score" style={{ background: 'var(--color-bg-body)', padding: '0.5rem 1rem', borderRadius: 'var(--radius-lg)' }}>
                <span className={resultClass}>{activeMatch.team_goals}</span>
                <span style={{ color: 'var(--color-text-muted)', margin: '0 0.5rem' }}>-</span>
                <span className={isLoss ? 'score-win' : isWin ? 'score-loss' : 'score-draw'}>{activeMatch.opponent_goals}</span>
              </div>
            ) : (
              <div style={{ padding: '0.5rem 1rem', color: 'var(--color-text-muted)' }}>Score Hidden</div>
            )}
            <div style={{ flex: 1, textAlign: 'left', fontWeight: 600, fontSize: '1.25rem' }}>
              {activeMatch.opponent}
            </div>
          </div>

          {shootoutEvents.length > 0 && !activeMatch.hide_score && (
            <div style={{ marginTop: '0.6rem' }}>
              <span className="shootout-header-pill">
                Penalties: {shootoutTeamGoals} – {shootoutOppGoals}
              </span>
            </div>
          )}

          <div style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginTop: '1rem' }}>
            {new Date(activeMatch.date).toLocaleDateString('en-GB', {
              weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
            })}
          </div>

          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginTop: '1rem' }}>
            {activeMatch.is_locked ? (
              <button
                type="button"
                onClick={handleUnlockMatch}
                className="btn btn-secondary"
                style={{
                  width: 'auto',
                  padding: '0.45rem 1rem',
                  fontSize: '0.825rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  borderColor: 'rgba(217, 119, 6, 0.5)',
                  background: 'rgba(217, 119, 6, 0.1)',
                  color: '#b45309'
                }}
              >
                <Unlock size={14} /> Unlock Match
              </button>
            ) : (
              <>
                {showPotm && playersInMatch.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPotmDialog(true)}
                    className="btn btn-secondary"
                    style={{
                      width: 'auto',
                      padding: '0.45rem 1rem',
                      fontSize: '0.825rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      borderColor: 'rgba(217, 119, 6, 0.5)',
                      background: 'rgba(217, 119, 6, 0.1)',
                      color: '#b45309'
                    }}
                  >
                    <Star size={14} fill={potmPlayers.length > 0 ? 'currentColor' : 'none'} />
                    {potmPlayers.length > 0 ? 'Edit Player of the Match' : 'Add Player of the Match'}
                  </button>
                )}
                <button
                  onClick={handleReopenTracker}
                  className="btn btn-secondary"
                  style={{
                    width: 'auto',
                    padding: '0.45rem 1rem',
                    fontSize: '0.825rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}
                >
                  <Edit2 size={14} /> Re-open Match Tracker
                </button>
                {isFinished && (
                  <button
                    type="button"
                    onClick={() => setMatchLockedState(true)}
                    className="btn btn-secondary"
                    style={{
                      width: 'auto',
                      padding: '0.45rem 1rem',
                      fontSize: '0.825rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem'
                    }}
                    title="Lock this completed match to prevent accidental deletion or edits"
                  >
                    <Lock size={14} /> Lock Match
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Retrospective Timeline Prompt Banner */}
        {hasMissingGoals && !isFinished && (
          <div className="timeline-prompt-card">
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
              <Sparkles size={20} style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--color-text-main)', marginBottom: '0.25rem' }}>
                  Goal Order &amp; Timeline Not Configured
                </div>
                <p>
                  This match has <strong>{activeMatch.team_goals}</strong> team goal(s) and <strong>{activeMatch.opponent_goals}</strong> opponent goal(s) recorded in the match score, but only <strong>{goalEvents.length}</strong> goal event(s) in the chronological timeline.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.25rem' }}>
              <button
                className="btn btn-primary"
                onClick={handleAutoPopulateTimeline}
                disabled={autoPopulating}
                style={{ fontSize: '0.85rem', padding: '0.5rem 1rem', gap: '0.4rem', display: 'inline-flex', alignItems: 'center' }}
              >
                <Sparkles size={16} />
                {autoPopulating ? 'Auto-populating...' : 'Auto-populate Timeline from Match Stats'}
              </button>
            </div>
          </div>
        )}

        {/* Match Timeline Section */}
        <div className="card timeline-card" style={{ marginBottom: '1.5rem' }}>
          <div className="timeline-header">
            <div className="timeline-header-title">
              <Clock size={18} style={{ color: 'var(--color-primary)' }} />
              <span>Match Timeline</span>
            </div>
            {!isFinished && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {timelineItems.length > 1 && (
                  <button
                    onClick={handleResetTimelineOrder}
                    className="btn btn-secondary"
                    title="Reset order so Team goals appear first and Opponent goals at end"
                    style={{ fontSize: '0.78rem', padding: '0.35rem 0.65rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    <RotateCcw size={13} /> Reset Order
                  </button>
                )}
                <button
                  onClick={() => {
                    setNewGoalType('TEAM');
                    setNewGoalScorerId(playersInMatch.length > 0 ? playersInMatch[0].id : 'UNASSIGNED');
                    setNewGoalAssisterId('');
                    setAddGoalModalOpen(true);
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <Plus size={15} /> Add Goal
                </button>
              </div>
            )}
          </div>

          {!isFinished && (
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginBottom: '1rem', marginTop: '-0.25rem' }}>
              Use the <strong>▲</strong> and <strong>▼</strong> arrows to set the exact chronological order of how the goals were scored. You can also assign assists or link unassigned goals.
            </p>
          )}

          {loadingEvents ? (
            <div className="empty-state" style={{ padding: '1.5rem 0' }}>Loading match timeline...</div>
          ) : timelineItems.length === 0 ? (
            <div className="empty-state" style={{ padding: '1.5rem 0' }}>
              <p style={{ margin: 0 }}>No goals recorded in the timeline yet.</p>
              {expectedTotalGoals > 0 && !isFinished && (
                <button
                  className="btn btn-primary mt-3"
                  onClick={handleAutoPopulateTimeline}
                  disabled={autoPopulating}
                  style={{ fontSize: '0.85rem' }}
                >
                  <Sparkles size={15} style={{ marginRight: '0.35rem' }} /> Auto-populate from Match Stats
                </button>
              )}
            </div>
          ) : (
            <div className="timeline-list">
              {timelineDisplayItems.map((entry) => {
                if (entry.type === 'divider') {
                  return (
                    <div key={entry.key} className="timeline-period-divider" role="separator">
                      <span>{entry.label}</span>
                    </div>
                  );
                }
                const item = entry.goal;
                const index = entry.idx;
                const isFirst = index === 0;
                const isLast = index === timelineItems.length - 1;
                const isLinkingAssist = linkingAssistEventId === item.id;

                return (
                  <div key={item.id} style={{ display: 'flex', flexDirection: 'column' }}>
                    <div className="timeline-item">
                      {!isFinished ? (
                        <select
                          className="timeline-order-select"
                          value={item.orderNumber}
                          onChange={(e) => handleMoveGoal(index, parseInt(e.target.value, 10) - 1)}
                          title="Change goal order position"
                        >
                          {timelineItems.map((_, i) => (
                            <option key={i + 1} value={i + 1}>#{i + 1}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="timeline-order">#{item.orderNumber}</span>
                      )}
                      <div className="timeline-score">{item.scoreFormatted}</div>

                      <div className="timeline-content">
                        {item.isOpponent ? (
                          <>
                            <div className="timeline-title opponent">
                              <Shield size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.3rem' }} />
                              {activeMatch.opponent} Goal
                            </div>
                            <div className="timeline-subtitle">Opponent scored</div>
                          </>
                        ) : item.isUnassigned ? (
                          <>
                            <div className="timeline-title unassigned" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <HelpCircle size={14} style={{ display: 'inline', verticalAlign: 'middle' }} />
                              <span>Team Goal (Unassigned)</span>
                              {!isFinished && (
                                <button
                                  onClick={() => {
                                    setAssigningGoalEvent(item);
                                    setSelectedScorerId(playersInMatch.length > 0 ? playersInMatch[0].id : '');
                                  }}
                                  className="btn btn-secondary"
                                  style={{ padding: '0.15rem 0.5rem', fontSize: '0.72rem', height: 'auto' }}
                                >
                                  Assign Scorer
                                </button>
                              )}
                            </div>
                            <div className="timeline-subtitle">Assign a player who scored this goal</div>
                          </>
                        ) : (
                          <>
                            <div className="timeline-title">
                              <Target size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '0.3rem', color: 'var(--color-primary)' }} />
                              {item.scorerName}
                            </div>
                            <div className="timeline-subtitle" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {item.assisterName ? (
                                <>
                                  <span style={{ color: 'var(--color-primary-dark)', fontWeight: 600 }}>
                                    Assist: {item.assisterName}
                                  </span>
                                  {!isFinished && (
                                    <>
                                      <button
                                        onClick={() => setLinkingAssistEventId(isLinkingAssist ? null : item.id)}
                                        className="btn-icon-subtle"
                                        title="Change assist"
                                        style={{ padding: '0.1rem 0.3rem' }}
                                      >
                                        <ChevronDown size={13} />
                                      </button>
                                      <button
                                        onClick={() => handleAssignAssist(item.id, null)}
                                        className="btn-icon-subtle"
                                        title="Remove assist"
                                        style={{ padding: '0.1rem 0.3rem' }}
                                      >
                                        <X size={13} />
                                      </button>
                                    </>
                                  )}
                                </>
                              ) : !isFinished ? (
                                <button
                                  onClick={() => setLinkingAssistEventId(isLinkingAssist ? null : item.id)}
                                  className="btn btn-secondary"
                                  style={{ padding: '0.15rem 0.5rem', fontSize: '0.72rem', height: 'auto' }}
                                >
                                  + Link Assist
                                </button>
                              ) : null}
                            </div>
                          </>
                        )}
                        <GoalDetailBadges event={item} />
                      </div>

                      {!isFinished && (
                        <div className="timeline-actions">
                          {((!isOpponent && showGoalDetails) || (isOpponent && showConcededGoalDetails)) && (
                            <button
                              type="button"
                              className={`btn-timeline-tag ${hasAnyGoalDetails(item) ? 'has-tags' : ''}`}
                              onClick={() => setEditingGoalDetailsEvent(item)}
                              title={hasAnyGoalDetails(item) ? 'Edit goal details' : 'Tag goal details'}
                            >
                              <Tag size={12} />
                            </button>
                          )}
                          <select
                            className="timeline-period-select"
                            value={item.period || '1H'}
                            onChange={(e) => handleChangeGoalPeriod(item.id, e.target.value)}
                            title="Change match half for this goal"
                            aria-label="Goal half"
                          >
                            {allowedPeriods.map((p) => (
                              <option key={p} value={p}>{PERIOD_SHORT_LABELS[p]}</option>
                            ))}
                          </select>
                          <button
                            className="btn-timeline-arrow"
                            onClick={() => handleMoveGoal(index, index - 1)}
                            disabled={isFirst}
                            title="Move earlier"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            className="btn-timeline-arrow"
                            onClick={() => handleMoveGoal(index, index + 1)}
                            disabled={isLast}
                            title="Move later"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            className="btn-timeline-del"
                            onClick={() => handleDeleteGoal(item.id)}
                            title="Delete goal"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Inline assister selector dropdown */}
                    {!isFinished && isLinkingAssist && (
                      <div
                        style={{
                          margin: '0.25rem 0 0.5rem 2.5rem',
                          border: '1px solid var(--color-border)',
                          borderRadius: 'var(--radius-lg)',
                          overflow: 'hidden',
                          background: 'var(--color-bg-card)',
                          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)'
                        }}
                      >
                        <div
                          onClick={() => handleAssignAssist(item.id, null)}
                          style={{
                            padding: '0.55rem 0.85rem',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: '0.8rem',
                            color: 'var(--color-text-muted)',
                            borderBottom: '1px solid var(--color-border-light)'
                          }}
                        >
                          <X size={12} style={{ marginRight: '0.4rem', verticalAlign: 'middle' }} />
                          Unassisted / Clear Assist
                        </div>
                        {playersInMatch
                          .filter((p) => p.id !== item.scorer_id)
                          .map((p) => (
                            <div
                              key={p.id}
                              onClick={() => handleAssignAssist(item.id, p.id)}
                              style={{
                                padding: '0.55rem 0.85rem',
                                cursor: 'pointer',
                                fontSize: '0.825rem',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                borderBottom: '1px solid var(--color-border-light)',
                                background: item.assister_id === p.id ? 'var(--color-primary-light)' : 'transparent',
                                color: item.assister_id === p.id ? 'var(--color-primary-dark)' : 'var(--color-text-main)'
                              }}
                            >
                              {item.assister_id === p.id && <Check size={12} />}
                              {p.name}
                            </div>
                          ))}
                        <div
                          onClick={() => setLinkingAssistEventId(null)}
                          style={{
                            padding: '0.4rem 0.85rem',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                            textAlign: 'center',
                            color: 'var(--color-text-muted)'
                          }}
                        >
                          Cancel
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Goalkeeper Saves Log (shown when save_events exist for this match) */}
        {saveEvents.length > 0 && (
          <div className="card mb-4">
            <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Shield size={18} color="var(--color-primary)" />
                <div>
                  <h3 className="title-md" style={{ margin: 0 }}>Goalkeeper Saves Log</h3>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    {saveEvents.length} {saveEvents.length === 1 ? 'save' : 'saves'} logged
                  </span>
                </div>
              </div>
            </div>
            <div className="defensive-log-list">
              {saveEvents.map((evt, idx) => {
                const gk = squad.find((p) => String(p.id) === String(evt.player_id));
                return (
                  <div key={evt.id || idx} className="defensive-log-row">
                    <span className="match-shot-num">#{idx + 1}</span>
                    <div className="defensive-log-body">
                      <span className="defensive-log-player">{gk ? gk.name : 'Goalkeeper'}</span>
                      {hasAnySaveDetails(evt) ? (
                        <SaveDetailBadges event={evt} />
                      ) : (
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                          Untagged
                        </span>
                      )}
                    </div>
                    {!isFinished && showSaveDetails && (
                      <button
                        type="button"
                        className={`btn-timeline-tag ${hasAnySaveDetails(evt) ? 'has-tags' : ''}`}
                        onClick={() => setEditingSaveEvent(evt)}
                        title={hasAnySaveDetails(evt) ? 'Edit save details' : 'Tag save details'}
                      >
                        <Tag size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Defensive Contributions Log (shown when dc_events exist for this match) */}
        {dcEvents.length > 0 && (
          <div className="card mb-4">
            <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={18} color="#0891b2" />
                <div>
                  <h3 className="title-md" style={{ margin: 0 }}>Defensive Contributions Log</h3>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    {dcEvents.length} {dcEvents.length === 1 ? 'action' : 'actions'} logged
                  </span>
                </div>
              </div>
            </div>
            <div className="defensive-log-list">
              {dcEvents.map((evt, idx) => {
                const pl = squad.find((p) => String(p.id) === String(evt.player_id));
                return (
                  <div key={evt.id || idx} className="defensive-log-row">
                    <span className="match-shot-num">#{idx + 1}</span>
                    <div className="defensive-log-body">
                      <span className="defensive-log-player">{pl ? pl.name : 'Unknown Player'}</span>
                      {hasAnyDCDetails(evt) ? (
                        <DCDetailBadges event={evt} />
                      ) : (
                        <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                          Untagged
                        </span>
                      )}
                    </div>
                    {!isFinished && showDCDetails && (
                      <button
                        type="button"
                        className={`btn-timeline-tag ${hasAnyDCDetails(evt) ? 'has-tags' : ''}`}
                        onClick={() => setEditingDCEvent(evt)}
                        title={hasAnyDCDetails(evt) ? 'Edit DC details' : 'Tag DC details'}
                      >
                        <Tag size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Penalty Shootout Section (shown only if shootout kicks were recorded) */}
        {shootoutEvents.length > 0 && (
          <div className="card mb-4">
            <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Target size={18} color="#7c3aed" />
                <div>
                  <h3 className="title-md" style={{ margin: 0 }}>Penalty Shootout</h3>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    {shootoutEvents.length} {shootoutEvents.length === 1 ? 'kick' : 'kicks'} recorded
                  </span>
                </div>
              </div>
              <span className="shootout-header-pill">
                {teamInfo.name} {shootoutTeamGoals} – {shootoutOppGoals} {activeMatch.opponent || 'Opposition'}
              </span>
            </div>

            <div className="shootout-kick-list">
              {shootoutEvents.map((kick, idx) => {
                const taker = kick.side === 'team'
                  ? (squad.find((p) => String(p.id) === String(kick.player_id))?.name || 'Unknown Player')
                  : (activeMatch.opponent || 'Opposition');
                return (
                  <div key={kick.id || idx} className="shootout-kick-row">
                    <span className="match-shot-num">#{idx + 1}</span>
                    <span className={`match-shot-badge ${kick.result}`}>
                      {kick.result === 'scored' ? '⚽ Scored' : kick.result === 'saved' ? '🧤 Saved' : '❌ Missed'}
                    </span>
                    <span className="match-shot-player" style={{ flex: 1 }}>{taker}</span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                      {kick.side === 'team' ? teamInfo.name : (activeMatch.opponent || 'Opponent')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Match Shot Map & Chronological Shot Log */}
        {showShotPitchMap && enrichedShots.length > 0 && (
          <div className="card mb-4">
            <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Crosshair size={18} color="#ea580c" />
                <div>
                  <h3 className="title-md" style={{ margin: 0 }}>Match Shot Map</h3>
                  <span style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                    {matchShotSummary.mappedCount} of {matchShotSummary.total} shots mapped
                  </span>
                </div>
              </div>
              {(shotFilterPlayer !== 'ALL' || shotFilterResult !== 'ALL') && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', padding: '0.3rem 0.65rem', fontSize: '0.75rem' }}
                  onClick={() => {
                    setShotFilterPlayer('ALL');
                    setShotFilterResult('ALL');
                    setSelectedShotId(null);
                  }}
                >
                  Reset Filters
                </button>
              )}
            </div>

            <div className="match-shot-filters">
              <select
                className="input select"
                value={shotFilterPlayer}
                onChange={(e) => {
                  setShotFilterPlayer(e.target.value);
                  setSelectedShotId(null);
                }}
                aria-label="Filter match shots by player"
              >
                <option value="ALL">All Players</option>
                {shotPlayersList.map((p) => (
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
                  setSelectedShotId(null);
                }}
                aria-label="Filter match shots by outcome"
              >
                <option value="ALL">All Attempts</option>
                <option value="scored">Goals Only</option>
                <option value="on_target">On Target (Goals + Saved)</option>
                <option value="saved">Saved</option>
                <option value="missed">Missed (Off Target)</option>
                <option value="blocked">Blocked</option>
              </select>
            </div>

            <div className={`shot-analytics-kpis ${shotFilterResult === 'ALL' ? 'is-three-cols' : ''}`}>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Shots</div>
                <div className="shot-kpi-value">{matchShotSummary.total}</div>
                <div className="shot-kpi-sub">{matchShotSummary.mappedCount} mapped</div>
              </div>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Goals</div>
                <div className="shot-kpi-value" style={{ color: '#16a34a' }}>{matchShotSummary.scored}</div>
                <div className="shot-kpi-sub" style={{ display: 'flex', flexDirection: 'column', gap: '0.08rem', marginTop: '0.15rem' }}>
                  <span>{matchShotSummary.saved} saved</span>
                  <span>{matchShotSummary.missed} missed</span>
                  <span>{matchShotSummary.blocked} blocked</span>
                </div>
              </div>
              {shotFilterResult === 'ALL' && (
                <div className="shot-kpi-box">
                  <div className="shot-kpi-label">On Target %</div>
                  <div className="shot-kpi-value" style={{ color: '#0891b2' }}>
                    {matchShotSummary.total > 0 ? `${matchShotSummary.accuracyPct}%` : '—'}
                  </div>
                  <div className="shot-kpi-sub">{matchShotSummary.onTarget} on target</div>
                </div>
              )}
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Inside Box %</div>
                <div className="shot-kpi-value" style={{ color: '#ea580c' }}>
                  {matchShotSummary.insideBoxPct !== null ? `${matchShotSummary.insideBoxPct}%` : '—'}
                </div>
                <div className="shot-kpi-sub">
                  {matchShotSummary.insideBoxCount} in · {matchShotSummary.outsideBoxCount} out
                </div>
              </div>
              <div className="shot-kpi-box">
                <div className="shot-kpi-label">Expected Goals (xG)</div>
                <div className="shot-kpi-value" style={{ color: '#7c3aed' }}>
                  {matchShotSummary.totalXG !== null ? matchShotSummary.totalXG.toFixed(2) : '—'}
                </div>
                <div className="shot-kpi-sub">
                  {matchShotSummary.xgPerShot !== null ? `${matchShotSummary.xgPerShot.toFixed(2)} xG/shot` : 'Needs mapped shots'}
                </div>
              </div>
              {shotFilterResult === 'ALL' && (
                <div className="shot-kpi-box">
                  <div className="shot-kpi-label">G − xG</div>
                  <div
                    className="shot-kpi-value"
                    style={{
                      color: matchShotSummary.xgDiff === null
                        ? 'var(--color-text-main)'
                        : matchShotSummary.xgDiff >= 0
                          ? '#16a34a'
                          : '#d97706'
                    }}
                  >
                    {matchShotSummary.xgDiff !== null
                      ? `${matchShotSummary.xgDiff >= 0 ? '+' : ''}${matchShotSummary.xgDiff.toFixed(2)}`
                      : '—'}
                  </div>
                  <div className="shot-kpi-sub">
                    {matchShotSummary.mappedScored} goals on {matchShotSummary.mappedCount} mapped
                  </div>
                </div>
              )}
            </div>

            {matchShotSummary.mappedCount > 0 && (
              <div className="shot-pitch-section">
                <PitchShotMap
                  readOnly
                  allowFullScroll
                  scaleByXG
                  defaultScope="attacking"
                  existingShots={filteredMatchShots}
                  selectedShotId={selectedShot?.id ?? null}
                  onSelectShot={(s) => setSelectedShotId((prev) => (prev === s.id ? null : s.id))}
                />
              </div>
            )}

            {selectedShot && (
              <div className="shot-selected-pill">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="match-shot-num">#{selectedShot.shotNumber}</span>
                  <strong>{selectedShot.playerName}</strong>
                  <span className={`match-shot-badge ${selectedShot.result}`}>
                    {SHOT_RESULT_META[selectedShot.result]?.icon} {SHOT_RESULT_META[selectedShot.result]?.label || selectedShot.result}
                  </span>
                  {selectedShot.zoneKey && <span>· {ZONE_LABELS[selectedShot.zoneKey]}</span>}
                  {typeof selectedShot.xg === 'number' && <span>· xG {selectedShot.xg.toFixed(2)}</span>}
                  {selectedShot.timeLabel && <span style={{ color: 'var(--color-text-muted)' }}>· {selectedShot.timeLabel}</span>}
                </div>
                <button
                  type="button"
                  className="btn-icon"
                  onClick={() => setSelectedShotId(null)}
                  aria-label="Clear selected shot"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <div className="match-shot-log-header">
              <span className="shot-kpi-label">Shot Log (Chronological)</span>
              <span style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                {filteredMatchShots.length} {filteredMatchShots.length === 1 ? 'shot' : 'shots'}
              </span>
            </div>

            {filteredMatchShots.length === 0 ? (
              <div className="dynamics-stat-empty" style={{ textAlign: 'center', padding: '1rem' }}>
                No shots match the selected filters.
              </div>
            ) : (
              <div className="match-shot-list">
                {filteredMatchShots.map((shot) => {
                  const isSelected = selectedShot?.id === shot.id;
                  const meta = SHOT_RESULT_META[shot.result] || { label: shot.result, icon: '🎯' };
                  return (
                    <button
                      key={shot.id || shot.shotNumber}
                      type="button"
                      className={`match-shot-row ${isSelected ? 'selected' : ''}`}
                      onClick={() => setSelectedShotId((prev) => (prev === shot.id ? null : shot.id))}
                    >
                      <span className="match-shot-num">#{shot.shotNumber}</span>
                      <span className={`match-shot-badge ${shot.result}`}>
                        {meta.icon} {meta.label}
                      </span>
                      <div className="match-shot-main">
                        <span className="match-shot-player">{shot.playerName}</span>
                        <span className="match-shot-meta">
                          {shot.mapped ? (
                            <>
                              {shot.zoneKey ? ZONE_LABELS[shot.zoneKey] : 'Mapped'}
                              {typeof shot.xg === 'number' ? ` · xG ${shot.xg.toFixed(2)}` : ''}
                            </>
                          ) : (
                            'No location recorded'
                          )}
                        </span>
                      </div>
                      {shot.timeLabel && (
                        <span className="match-shot-time">{shot.timeLabel}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Player stats table */}
        <div className="card">
          <div className="flex-between" style={{ borderBottom: '1px solid var(--color-border)', paddingBottom: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h3 className="title-md" style={{ margin: 0 }}>
              Player Performances
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {showPotm && playersInMatch.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPotmDialog(true)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: '999px',
                    background: 'rgba(217, 119, 6, 0.12)',
                    border: '1px solid #d97706',
                    color: '#b45309',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  <Star size={13} fill={potmPlayers.length > 0 ? 'currentColor' : 'none'} />
                  {potmPlayers.length > 0
                    ? `Player of the Match: ${potmPlayers.map((p) => p.name).join(', ')}`
                    : 'Set Player of the Match'}
                </button>
              )}
              {mostInfluentialPlayer && (
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '999px',
                  background: 'rgba(16, 185, 129, 0.12)',
                  border: '1px solid #10b981',
                  color: '#10b981',
                  fontSize: '0.75rem',
                  fontWeight: 700
                }}>
                  <Sparkles size={13} /> Most Influential: {mostInfluentialPlayer.name} ({mostInfluentialPlayer.matchPoints} pts)
                </div>
              )}
            </div>
          </div>
          {playersInMatch.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table className="stats-table">
                <thead>
                  <tr>
                    <th>Player</th>
                    {!teamInfo.hide_positions && <th>Pos</th>}
                    <th style={{ textAlign: 'center' }}><Target size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> G</th>
                    {showAttempts && (
                      <th style={{ textAlign: 'center' }}><Crosshair size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> Att</th>
                    )}
                    <th style={{ textAlign: 'center' }}><Award size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> A</th>
                    <th style={{ textAlign: 'center' }}>G+A</th>
                    <th style={{ textAlign: 'center' }}><Shield size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> S</th>
                    {showDC && (
                      <th style={{ textAlign: 'center' }}><ShieldCheck size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> DC</th>
                    )}
                    {showPerformancePoints && (
                      <th style={{ textAlign: 'center' }}>Pts</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {playersInMatch.map(p => (
                    <tr key={p.id}>
                      <td style={{ fontWeight: 600 }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <span>{p.name}</span>
                          {p.is_goalkeeper && (
                            <span className="badge-gk-mini" title="Goalkeeper">GK</span>
                          )}
                          {showCaptain && p.is_captain && (
                            <span className="badge-captain-mini" title="Captain">C</span>
                          )}
                          {showPotm && p.is_potm && (
                            <span className="badge-potm-mini" title="Player of the Match">★ POTM</span>
                          )}
                        </div>
                      </td>
                      {!teamInfo.hide_positions && <td><span className="badge-pos">{p.position}</span></td>}
                      <td style={{ textAlign: 'center', fontWeight: p.goals > 0 ? 600 : 400 }}>{p.goals}</td>
                      {showAttempts && (
                        <td style={{ textAlign: 'center', fontWeight: p.attempts > 0 ? 600 : 400, color: p.attempts > 0 ? '#ea580c' : 'inherit' }}>{p.attempts}</td>
                      )}
                      <td style={{ textAlign: 'center', fontWeight: p.assists > 0 ? 600 : 400 }}>{p.assists}</td>
                      <td style={{ textAlign: 'center', fontWeight: p.goals + p.assists > 0 ? 700 : 400, color: p.goals + p.assists > 0 ? 'var(--color-stat-involvements)' : 'inherit' }}>
                        {p.goals + p.assists}
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: p.saves > 0 ? 600 : 400 }}>{p.saves}</td>
                      {showDC && (
                        <td style={{ textAlign: 'center', fontWeight: p.defensive_contributions > 0 ? 600 : 400, color: p.defensive_contributions > 0 ? '#0891b2' : 'inherit' }}>{p.defensive_contributions}</td>
                      )}
                      {showPerformancePoints && (
                        <td style={{ textAlign: 'center', fontWeight: 700, color: '#10b981' }}>{p.matchPoints}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ background: 'var(--color-bg-body)', fontWeight: 700 }}>
                    <td colSpan={teamInfo.hide_positions ? 1 : 2} style={{ textAlign: 'right', paddingRight: '1rem' }}>Totals</td>
                    <td style={{ textAlign: 'center' }}>{totalGoals}</td>
                    {showAttempts && <td style={{ textAlign: 'center', color: '#ea580c' }}>{totalAttempts}</td>}
                    <td style={{ textAlign: 'center' }}>{totalAssists}</td>
                    <td style={{ textAlign: 'center' }}>{totalGoals + totalAssists}</td>
                    <td style={{ textAlign: 'center' }}>{totalSaves}</td>
                    {showDC && <td style={{ textAlign: 'center', color: '#0891b2' }}>{totalDC}</td>}
                    {showPerformancePoints && <td style={{ textAlign: 'center', fontWeight: 800, color: '#10b981' }}>{totalMatchPoints.toFixed(1)}</td>}
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : (
            <div className="empty-state">No players recorded for this match.</div>
          )}
        </div>
      </div>

      {/* Modal: Assign Scorer for Unassigned Team Goal */}
      {assigningGoalEvent && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '420px' }}>
            <div className="flex-between mb-4">
              <h3 className="title-md" style={{ margin: 0 }}>Assign Scorer to Goal</h3>
              <button
                className="btn-icon"
                onClick={() => {
                  setAssigningGoalEvent(null);
                  setSelectedScorerId('');
                }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', marginBottom: '1.25rem' }}>
              Select who scored this team goal and optionally select who provided the assist:
            </p>

            <div className="form-group mb-4">
              <label className="form-label" style={{ fontWeight: 600 }}>Goalscorer</label>
              <select
                className="form-control"
                value={selectedScorerId}
                onChange={(e) => setSelectedScorerId(e.target.value)}
              >
                <option value="" disabled>-- Select Goalscorer --</option>
                {playersInMatch.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>

            {selectedScorerId && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>Assist (Optional)</label>
                <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)' }}>
                  <button
                    className="modal-option-btn"
                    onClick={() => handleAssignScorer(null)}
                    style={{ borderBottom: '1px solid var(--color-border)' }}
                  >
                    <span>No Assist (Unassisted)</span>
                  </button>
                  {playersInMatch
                    .filter((p) => p.id !== selectedScorerId)
                    .map((p) => (
                      <button
                        key={p.id}
                        className="modal-option-btn"
                        onClick={() => handleAssignScorer(p.id)}
                      >
                        <span>{p.name}</span>
                        <Award size={14} style={{ color: 'var(--color-secondary)' }} />
                      </button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Add Goal Manually */}
      {addGoalModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '460px', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
            <div className="flex-between mb-3">
              <h3 className="title-md" style={{ margin: 0 }}>Add Goal to Timeline</h3>
              <button className="btn-icon" onClick={() => setAddGoalModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div style={{ overflowY: 'auto', flex: 1, paddingRight: '0.15rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem' }}>
                <button
                  type="button"
                  className={`btn ${newGoalType === 'TEAM' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setNewGoalType('TEAM')}
                >
                  {teamInfo.name} Goal
                </button>
                <button
                  type="button"
                  className={`btn ${newGoalType === 'OPPONENT' ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ flex: 1 }}
                  onClick={() => setNewGoalType('OPPONENT')}
                >
                  {activeMatch.opponent} Goal
                </button>
              </div>

              {newGoalType === 'TEAM' ? (
                <>
                  <div className="form-group mb-3">
                    <label className="form-label">Goalscorer</label>
                    <select
                      className="form-control"
                      value={newGoalScorerId}
                      onChange={(e) => {
                        setNewGoalScorerId(e.target.value);
                        if (newGoalAssisterId === e.target.value) setNewGoalAssisterId('');
                      }}
                    >
                      <option value="UNASSIGNED">Unassigned Team Goal</option>
                      {playersInMatch.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  {newGoalScorerId !== 'UNASSIGNED' && (
                    <div className="form-group mb-3">
                      <label className="form-label">Assist (Optional)</label>
                      <select
                        className="form-control"
                        value={newGoalAssisterId}
                        onChange={(e) => setNewGoalAssisterId(e.target.value)}
                      >
                        <option value="">No Assist (Unassisted)</option>
                        {playersInMatch
                          .filter((p) => p.id !== newGoalScorerId)
                          .map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                      </select>
                    </div>
                  )}

                  {showGoalDetails && (
                    <div style={{ borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem', marginBottom: '1rem' }}>
                      <GoalDetailsFields
                        compact
                        finishType={newGoalFinishType}
                        onChangeFinishType={setNewGoalFinishType}
                        goalSource={newGoalSource}
                        onChangeGoalSource={setNewGoalSource}
                        finishStyle={newGoalFinishStyle}
                        onChangeFinishStyle={setNewGoalFinishStyle}
                        goalNote={newGoalNote}
                        onChangeGoalNote={setNewGoalNote}
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', marginBottom: showConcededGoalDetails ? '1rem' : '1.5rem' }}>
                    This will add an opposition goal for <strong>{activeMatch.opponent}</strong> at the end of the timeline and increment the opponent score.
                  </p>
                  {showConcededGoalDetails && (
                    <div style={{ borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem', marginBottom: '1rem' }}>
                      <GoalDetailsFields
                        compact
                        variant="conceded"
                        goalSource={newGoalSource}
                        onChangeGoalSource={setNewGoalSource}
                        goalNote={newGoalNote}
                        onChangeGoalNote={setNewGoalNote}
                      />
                    </div>
                  )}
                </>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAddGoalModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleAddGoal}
              >
                Add Goal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Goal Details Edit Modal */}
      <GoalDetailsModal
        isOpen={Boolean(editingGoalDetailsEvent)}
        mode="edit"
        variant={editingGoalDetailsEvent?.isOpponent ? 'conceded' : 'team'}
        title={editingGoalDetailsEvent?.isOpponent ? 'Edit Conceded Goal Details' : 'Edit Goal Details'}
        subtitle={
          editingGoalDetailsEvent
            ? `Goal #${editingGoalDetailsEvent.orderNumber} — ${editingGoalDetailsEvent.scorerName}`
            : ''
        }
        initialFinishType={editingGoalDetailsEvent?.finish_type}
        initialGoalSource={editingGoalDetailsEvent?.goal_source}
        initialFinishStyle={editingGoalDetailsEvent?.finish_style}
        initialGoalNote={editingGoalDetailsEvent?.goal_note}
        onSave={(details) => {
          if (editingGoalDetailsEvent) {
            handleUpdateGoalDetails(editingGoalDetailsEvent.id, details);
          }
        }}
        onClose={() => setEditingGoalDetailsEvent(null)}
      />

      {/* Save Details Edit Modal */}
      <SaveDetailsModal
        isOpen={Boolean(editingSaveEvent)}
        mode="edit"
        title="Edit Save Details"
        subtitle={
          editingSaveEvent
            ? squad.find((p) => String(p.id) === String(editingSaveEvent.player_id))?.name || 'Goalkeeper'
            : ''
        }
        initialSaveType={editingSaveEvent?.save_type}
        initialShotSituation={editingSaveEvent?.shot_situation}
        onSave={(details) => {
          if (editingSaveEvent) handleUpdateSaveDetails(editingSaveEvent.id, details);
        }}
        onClose={() => setEditingSaveEvent(null)}
      />

      {/* DC Details Edit Modal */}
      <DCDetailsModal
        isOpen={Boolean(editingDCEvent)}
        mode="edit"
        showHighlights={showDCHighlights}
        title="Edit Defensive Action"
        subtitle={
          editingDCEvent
            ? squad.find((p) => String(p.id) === String(editingDCEvent.player_id))?.name || 'Player'
            : ''
        }
        initialDCType={editingDCEvent?.dc_type}
        initialDCHighlight={editingDCEvent?.dc_highlight}
        onSave={(details) => {
          if (editingDCEvent) handleUpdateDCDetails(editingDCEvent.id, details);
        }}
        onClose={() => setEditingDCEvent(null)}
      />

      {/* Player of the Match Modal */}
      {showPotm && showPotmDialog && (
        <div className="modal-overlay" onClick={() => setShowPotmDialog(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px' }}>
            <div className="flex-between mb-3">
              <h3 className="title-md" style={{ marginBottom: 0 }}>Player of the Match</h3>
              <button onClick={() => setShowPotmDialog(false)} className="btn-icon" aria-label="Close">
                <X size={20} />
              </button>
            </div>

            <p style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
              Select the standout Player of the Match.
            </p>

            <div style={{ maxHeight: '55vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.4rem', paddingRight: '0.2rem' }}>
              {playersInMatch.map((player) => {
                const isPotm = !!player.is_potm;
                return (
                  <div
                    key={player.id}
                    onClick={() => togglePotm(player.id)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.7rem 0.85rem',
                      cursor: 'pointer',
                      background: isPotm ? 'rgba(217, 119, 6, 0.12)' : 'var(--color-bg-card)',
                      border: `1.5px solid ${isPotm ? '#d97706' : 'var(--color-border-light)'}`,
                      borderRadius: 'var(--radius-xl)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                      <div
                        className="avatar"
                        style={{
                          background: isPotm ? '#d97706' : 'var(--color-border-light)',
                          color: isPotm ? '#ffffff' : 'var(--color-text-muted)',
                          width: '2.2rem',
                          height: '2.2rem',
                          fontWeight: 700,
                          fontSize: '0.85rem'
                        }}
                      >
                        {isPotm ? <Star size={14} fill="currentColor" /> : player.name.charAt(0).toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.9rem', color: isPotm ? '#b45309' : 'var(--color-text-main)' }}>
                          {player.name}
                        </div>
                        {!teamInfo.hide_positions && player.position && (
                          <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                            {player.position}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      {isPotm ? (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: '#ffffff',
                          backgroundColor: '#d97706',
                          padding: '0.25rem 0.6rem',
                          borderRadius: 'var(--radius-full)'
                        }}>
                          <Check size={13} /> POTM
                        </span>
                      ) : (
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: 'var(--color-text-light)',
                          padding: '0.25rem 0.6rem',
                          borderRadius: 'var(--radius-full)',
                          border: '1px solid var(--color-border)'
                        }}>
                          Select
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button onClick={() => setShowPotmDialog(false)} className="btn btn-primary mt-4" style={{ width: '100%' }}>
              Done
            </button>
          </div>
        </div>
      )}

      {/* In-app Warning and Confirmation Dialog */}
      <ConfirmDialog {...dialogConfig} />
    </div>
  );
}
