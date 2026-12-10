import React, { useState, useEffect } from 'react';
import { X, Sparkles, Tag } from 'lucide-react';
import {
  FINISH_TYPES,
  OPEN_PLAY_SOURCES,
  SET_PIECE_SOURCES,
  FINISH_STYLES,
  getFinishTypeMeta,
  getGoalSourceMeta,
  getFinishStyleMeta
} from '../utils/goalDetails';

/**
 * Reusable inline pill selectors for Goal Details.
 * Used both inside GoalDetailsModal and inside the Add Goal modal in MatchReportView.
 */
export function GoalDetailsFields({
  finishType,
  onChangeFinishType,
  goalSource,
  onChangeGoalSource,
  finishStyle,
  onChangeFinishStyle,
  goalNote,
  onChangeGoalNote,
  variant = 'team', // 'team' | 'conceded'
  compact = false
}) {
  const toggleValue = (current, next, setter) => {
    setter(current === next ? null : next);
  };
  const isConceded = variant === 'conceded';

  return (
    <div className={`goal-details-fields ${compact ? 'compact' : ''}`}>
      {/* Scored With (team goals only) */}
      {!isConceded && (
        <div className="goal-details-section">
          <div className="goal-details-section-label">Scored With</div>
          <div className="goal-detail-pill-grid cols-2">
            {FINISH_TYPES.map((item) => {
              const selected = finishType === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                  style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                  onClick={() => toggleValue(finishType, item.key, onChangeFinishType)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Build-Up */}
      <div className="goal-details-section">
        <div className="goal-details-section-label">Build-Up — Open Play</div>
        <div className="goal-detail-pill-wrap">
          {OPEN_PLAY_SOURCES.map((item) => {
            const selected = goalSource === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                onClick={() => toggleValue(goalSource, item.key, onChangeGoalSource)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="goal-details-section-label" style={{ marginTop: '0.65rem' }}>
          Build-Up — Set Pieces
        </div>
        <div className="goal-detail-pill-wrap">
          {SET_PIECE_SOURCES.map((item) => {
            const selected = goalSource === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                onClick={() => toggleValue(goalSource, item.key, onChangeGoalSource)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Finish Style / Highlights (team goals only) */}
      {!isConceded && (
        <div className="goal-details-section">
          <div className="goal-details-section-label">
            <Sparkles size={12} style={{ verticalAlign: '-1px', marginRight: '0.25rem' }} />
            Finish Style (Optional)
          </div>
          <div className="goal-detail-pill-wrap">
            {FINISH_STYLES.map((item) => {
              const selected = finishStyle === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                  style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                  onClick={() => toggleValue(finishStyle, item.key, onChangeFinishStyle)}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Optional Note */}
      <div className="goal-details-section" style={{ marginBottom: 0 }}>
        <label className="goal-details-section-label" style={{ display: 'block' }}>
          Note (Optional)
        </label>
        <input
          type="text"
          className="input"
          maxLength={120}
          placeholder={isConceded ? 'e.g. Unmarked at back post' : 'e.g. Top bins off the crossbar'}
          value={goalNote || ''}
          onChange={(e) => onChangeGoalNote(e.target.value)}
          style={{ fontSize: '0.85rem', padding: '0.5rem 0.7rem' }}
        />
      </div>
    </div>
  );
}

/**
 * Compact pill badges + optional note displayed on timeline rows in MatchTrackerView & MatchReportView.
 */
export function GoalDetailBadges({ event }) {
  if (!event) return null;
  const finishMeta = getFinishTypeMeta(event.finish_type);
  const sourceMeta = getGoalSourceMeta(event.goal_source);
  const styleMeta = getFinishStyleMeta(event.finish_style);
  const note = event.goal_note?.trim();

  if (!finishMeta && !sourceMeta && !styleMeta && !note) return null;

  return (
    <div className="goal-tag-container">
      {(finishMeta || sourceMeta || styleMeta) && (
        <div className="goal-tag-row">
          {finishMeta && (
            <span
              className="goal-tag-badge finish"
              style={{ borderColor: `${finishMeta.color}44`, background: `${finishMeta.color}14`, color: finishMeta.color }}
            >
              {finishMeta.shortLabel}
            </span>
          )}
          {sourceMeta && (
            <span
              className={`goal-tag-badge ${sourceMeta.category === 'set_piece' ? 'set-piece' : 'open-play'}`}
              style={{ borderColor: `${sourceMeta.color}44`, background: `${sourceMeta.color}14`, color: sourceMeta.color }}
            >
              {sourceMeta.shortLabel}
            </span>
          )}
          {styleMeta && (
            <span
              className="goal-tag-badge style"
              style={{ borderColor: `${styleMeta.color}44`, background: `${styleMeta.color}14`, color: styleMeta.color }}
            >
              {styleMeta.isHighlight ? '★ ' : ''}{styleMeta.shortLabel}
            </span>
          )}
        </div>
      )}
      {note && <div className="goal-tag-note">&ldquo;{note}&rdquo;</div>}
    </div>
  );
}

/**
 * Modal wrapper for capturing or editing Goal Details.
 */
export default function GoalDetailsModal({
  isOpen,
  title = 'Goal Details',
  subtitle = '',
  initialFinishType = null,
  initialGoalSource = null,
  initialFinishStyle = null,
  initialGoalNote = '',
  variant = 'team', // 'team' | 'conceded'
  mode = 'capture', // 'capture' | 'edit'
  onSave,
  onSkip,
  onClose
}) {
  const [finishType, setFinishType] = useState(initialFinishType);
  const [goalSource, setGoalSource] = useState(initialGoalSource);
  const [finishStyle, setFinishStyle] = useState(initialFinishStyle);
  const [goalNote, setGoalNote] = useState(initialGoalNote || '');

  useEffect(() => {
    if (isOpen) {
      setFinishType(initialFinishType || null);
      setGoalSource(initialGoalSource || null);
      setFinishStyle(initialFinishStyle || null);
      setGoalNote(initialGoalNote || '');
    }
  }, [isOpen, initialFinishType, initialGoalSource, initialFinishStyle, initialGoalNote]);

  if (!isOpen) return null;

  const hasAny = Boolean(finishType || goalSource || finishStyle || goalNote.trim());

  const handleSave = () => {
    onSave({
      finish_type: finishType || null,
      goal_source: goalSource || null,
      finish_style: finishStyle || null,
      goal_note: goalNote.trim() || null
    });
  };

  const handleClear = () => {
    setFinishType(null);
    setGoalSource(null);
    setFinishStyle(null);
    setGoalNote('');
  };

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0,0,0,0.55)',
        zIndex: 1150,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          if (mode === 'capture' && onSkip) onSkip();
          else if (onClose) onClose();
        }
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: '460px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '1.15rem'
        }}
      >
        {/* Header */}
        <div className="flex-between" style={{ marginBottom: '0.75rem', alignItems: 'flex-start', gap: '0.5rem' }}>
          <div>
            <h3 className="title-md" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Tag size={16} color="var(--color-primary)" />
              {title}
            </h3>
            {subtitle && (
              <div style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                {subtitle}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              if (mode === 'capture' && onSkip) onSkip();
              else if (onClose) onClose();
            }}
            className="btn-icon"
            title={mode === 'capture' ? 'Skip & save goal' : 'Close'}
          >
            <X size={20} />
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '0.15rem', marginBottom: '0.85rem' }}>
          <GoalDetailsFields
            variant={variant}
            finishType={finishType}
            onChangeFinishType={setFinishType}
            goalSource={goalSource}
            onChangeGoalSource={setGoalSource}
            finishStyle={finishStyle}
            onChangeFinishStyle={setFinishStyle}
            goalNote={goalNote}
            onChangeGoalNote={setGoalNote}
          />
        </div>

        {/* Footer */}
        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem' }}>
          {mode === 'capture' ? (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: 'auto', flex: 1 }}
                onClick={onSkip}
              >
                Skip
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto', flex: 1.4 }}
                onClick={handleSave}
              >
                {hasAny ? 'Save Details' : 'Save Goal'}
              </button>
            </>
          ) : (
            <>
              {hasAny && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', marginRight: 'auto', color: 'var(--color-danger)' }}
                  onClick={handleClear}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                style={{ width: 'auto' }}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: 'auto' }}
                onClick={handleSave}
              >
                Save
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
