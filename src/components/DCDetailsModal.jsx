import React, { useState, useEffect } from 'react';
import { X, ShieldCheck, Sparkles } from 'lucide-react';
import {
  DC_TYPES,
  DC_HIGHLIGHTS,
  getDCTypeMeta,
  getDCHighlightMeta
} from '../utils/dcDetails';

/**
 * Reusable inline pill selectors for Defensive Contribution Details (no text notes).
 */
export function DCDetailsFields({
  dcType,
  onChangeDCType,
  dcHighlight,
  onChangeDCHighlight,
  showHighlights = false,
  instantSelectAction = false,
  compact = false
}) {
  const handleSelectType = (key) => {
    if (instantSelectAction) {
      onChangeDCType(key);
      return;
    }
    onChangeDCType(dcType === key ? null : key);
  };

  return (
    <div className={`goal-details-fields ${compact ? 'compact' : ''}`}>
      {/* Action Type */}
      <div className="goal-details-section" style={{ marginBottom: showHighlights ? undefined : 0 }}>
        <div className="goal-details-section-label">
          Action Type {instantSelectAction ? '(1-Tap)' : ''}
        </div>
        <div className="goal-detail-pill-grid cols-2">
          {DC_TYPES.map((item) => {
            const selected = dcType === item.key;
            return (
              <button
                key={item.key}
                type="button"
                className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                onClick={() => handleSelectType(item.key)}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Optional Highlight Tag (only when DC Highlights toggle is enabled) */}
      {showHighlights && (
        <div className="goal-details-section" style={{ marginBottom: 0 }}>
          <div className="goal-details-section-label">
            <Sparkles size={12} style={{ verticalAlign: '-1px', marginRight: '0.25rem' }} />
            Defensive Highlight (Optional)
          </div>
          <div className="goal-detail-pill-wrap">
            {DC_HIGHLIGHTS.map((item) => {
              const selected = dcHighlight === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`goal-detail-pill ${selected ? 'selected' : ''}`}
                  style={selected ? { borderColor: item.color, background: `${item.color}18`, color: item.color } : undefined}
                  onClick={() => onChangeDCHighlight(dcHighlight === item.key ? null : item.key)}
                >
                  ★ {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Compact pill badges displayed on DC log rows.
 */
export function DCDetailBadges({ event }) {
  if (!event) return null;
  const typeMeta = getDCTypeMeta(event.dc_type);
  const hlMeta = getDCHighlightMeta(event.dc_highlight);
  if (!typeMeta && !hlMeta) return null;

  return (
    <div className="goal-tag-row">
      {typeMeta && (
        <span
          className="goal-tag-badge"
          style={{ borderColor: `${typeMeta.color}44`, background: `${typeMeta.color}14`, color: typeMeta.color }}
        >
          {typeMeta.shortLabel}
        </span>
      )}
      {hlMeta && (
        <span
          className="goal-tag-badge"
          style={{ borderColor: `${hlMeta.color}44`, background: `${hlMeta.color}14`, color: hlMeta.color }}
        >
          ★ {hlMeta.shortLabel}
        </span>
      )}
    </div>
  );
}

/**
 * Modal for capturing or editing Defensive Contribution Details.
 * In 'capture' mode when showHighlights is false, tapping an Action Type saves immediately in 1 tap!
 */
export default function DCDetailsModal({
  isOpen,
  title = 'Defensive Action',
  subtitle = '',
  initialDCType = null,
  initialDCHighlight = null,
  showHighlights = false,
  mode = 'capture', // 'capture' | 'edit'
  onSave,
  onSkip,
  onClose
}) {
  const [dcType, setDCType] = useState(initialDCType);
  const [dcHighlight, setDCHighlight] = useState(initialDCHighlight);

  useEffect(() => {
    if (isOpen) {
      setDCType(initialDCType || null);
      setDCHighlight(initialDCHighlight || null);
    }
  }, [isOpen, initialDCType, initialDCHighlight]);

  if (!isOpen) return null;

  const isOneTapCapture = mode === 'capture' && !showHighlights;
  const hasAny = Boolean(dcType || dcHighlight);

  const handleSave = () => {
    onSave({
      dc_type: dcType || null,
      dc_highlight: showHighlights ? (dcHighlight || null) : (initialDCHighlight || null)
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
          maxWidth: '410px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '1.15rem'
        }}
      >
        <div className="flex-between" style={{ marginBottom: '0.75rem', alignItems: 'flex-start', gap: '0.5rem' }}>
          <div>
            <h3 className="title-md" style={{ marginBottom: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={16} color="#0891b2" />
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
          <DCDetailsFields
            dcType={dcType}
            onChangeDCType={(val) => {
              if (isOneTapCapture) {
                onSave({ dc_type: val, dc_highlight: null });
              } else {
                setDCType(val);
              }
            }}
            dcHighlight={dcHighlight}
            onChangeDCHighlight={setDCHighlight}
            showHighlights={showHighlights || (mode === 'edit' && Boolean(initialDCHighlight))}
            instantSelectAction={isOneTapCapture}
          />
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem' }}>
          {mode === 'capture' ? (
            isOneTapCapture ? (
              <button type="button" className="btn btn-secondary" style={{ width: '100%' }} onClick={onSkip}>
                Skip (Log Plain DC)
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-secondary" style={{ width: 'auto', flex: 1 }} onClick={onSkip}>
                  Skip
                </button>
                <button type="button" className="btn btn-primary" style={{ width: 'auto', flex: 1.4 }} onClick={handleSave}>
                  {hasAny ? 'Save Details' : 'Done'}
                </button>
              </>
            )
          ) : (
            <>
              {hasAny && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', marginRight: 'auto', color: 'var(--color-danger)' }}
                  onClick={() => {
                    setDCType(null);
                    setDCHighlight(null);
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
