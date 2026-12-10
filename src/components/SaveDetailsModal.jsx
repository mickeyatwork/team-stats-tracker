import React, { useState, useEffect } from 'react';
import { X, Shield } from 'lucide-react';
import {
  SAVE_TYPES,
  SHOT_SITUATIONS,
  getSaveTypeMeta,
  getShotSituationMeta
} from '../utils/saveDetails';

/**
 * Reusable inline pill selectors for Goalkeeper Save Details (no text notes).
 */
export function SaveDetailsFields({
  saveType,
  onChangeSaveType,
  shotSituation,
  onChangeShotSituation,
  compact = false
}) {
  const toggleValue = (current, next, setter) => {
    setter(current === next ? null : next);
  };

  return (
    <div className={`goal-details-fields ${compact ? 'compact' : ''}`}>
      {/* Save Type */}
      <div className="goal-details-section">
        <div className="goal-details-section-label">Save Type</div>
        <div className="goal-detail-pill-grid cols-2">
          {SAVE_TYPES.map((item) => {
            const selected = saveType === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                onClick={() => toggleValue(saveType, item.key, onChangeSaveType)}
              >
                {item.isHighlight ? '★ ' : ''}{item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Shot Situation */}
      <div className="goal-details-section" style={{ marginBottom: 0 }}>
        <div className="goal-details-section-label">Shot Situation</div>
        <div className="goal-detail-pill-wrap">
          {SHOT_SITUATIONS.map((item) => {
            const selected = shotSituation === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                onClick={() => toggleValue(shotSituation, item.key, onChangeShotSituation)}
              >
                {item.isHighlight ? '★ ' : ''}{item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Compact pill badges displayed on save log rows.
 */
export function SaveDetailBadges({ event }) {
  if (!event) return null;
  const typeMeta = getSaveTypeMeta(event.save_type);
  const sitMeta = getShotSituationMeta(event.shot_situation);
  if (!typeMeta && !sitMeta) return null;

  return (
    <div className="goal-tag-row">
      {typeMeta && (
        <span
          className="goal-tag-badge"
          style={{ borderColor: `${typeMeta.color}44`, background: `${typeMeta.color}14`, color: typeMeta.color }}
        >
          {typeMeta.isHighlight ? '★ ' : ''}{typeMeta.shortLabel}
        </span>
      )}
      {sitMeta && (
        <span
          className="goal-tag-badge"
          style={{ borderColor: `${sitMeta.color}44`, background: `${sitMeta.color}14`, color: sitMeta.color }}
        >
          {sitMeta.isHighlight ? '★ ' : ''}{sitMeta.shortLabel}
        </span>
      )}
    </div>
  );
}

/**
 * Modal for capturing or editing Goalkeeper Save Details.
 */
export default function SaveDetailsModal({
  isOpen,
  title = 'Save Details',
  subtitle = '',
  initialSaveType = null,
  initialShotSituation = null,
  mode = 'capture', // 'capture' | 'edit'
  onSave,
  onSkip,
  onClose
}) {
  const [saveType, setSaveType] = useState(initialSaveType);
  const [shotSituation, setShotSituation] = useState(initialShotSituation);

  useEffect(() => {
    if (isOpen) {
      setSaveType(initialSaveType || null);
      setShotSituation(initialShotSituation || null);
    }
  }, [isOpen, initialSaveType, initialShotSituation]);

  if (!isOpen) return null;

  const hasAny = Boolean(saveType || shotSituation);

  const handleSave = () => {
    onSave({
      save_type: saveType || null,
      shot_situation: shotSituation || null
    });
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
          maxWidth: '430px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '1.15rem'
        }}
      >
        <div className="flex-between" style={{ marginBottom: '0.75rem', alignItems: 'flex-start', gap: '0.5rem' }}>
          <div>
            <h3 className="title-md" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Shield size={16} color="var(--color-primary)" />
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
            title={mode === 'capture' ? 'Skip' : 'Close'}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '0.15rem', marginBottom: '0.85rem' }}>
          <SaveDetailsFields
            saveType={saveType}
            onChangeSaveType={setSaveType}
            shotSituation={shotSituation}
            onChangeShotSituation={setShotSituation}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem' }}>
          {mode === 'capture' ? (
            <>
              <button type="button" className="btn btn-secondary" style={{ width: 'auto', flex: 1 }} onClick={onSkip}>
                Skip
              </button>
              <button type="button" className="btn btn-primary" style={{ width: 'auto', flex: 1.4 }} onClick={handleSave}>
                {hasAny ? 'Save Details' : 'Done'}
              </button>
            </>
          ) : (
            <>
              {hasAny && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', marginRight: 'auto', color: 'var(--color-danger)' }}
                  onClick={() => {
                    setSaveType(null);
                    setShotSituation(null);
                  }}
                >
                  Clear
                </button>
              )}
              <button type="button" className="btn btn-secondary" style={{ width: 'auto' }} onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" style={{ width: 'auto' }} onClick={handleSave}>
                Save
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
