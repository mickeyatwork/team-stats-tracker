import React from 'react';
import { X, ShieldCheck } from 'lucide-react';
import {
  DC_TYPES,
  DC_HIGHLIGHTS,
  getDCTypeMeta,
  getDCHighlightMeta
} from '../utils/dcDetails';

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
      {hlMeta ? (
        <span
          className="goal-tag-badge"
          style={{ borderColor: `${hlMeta.color}44`, background: `${hlMeta.color}14`, color: hlMeta.color }}
        >
          ★ {hlMeta.shortLabel}
        </span>
      ) : (
        typeMeta && (
          <span
            className="goal-tag-badge"
            style={{ borderColor: `${typeMeta.color}44`, background: `${typeMeta.color}14`, color: typeMeta.color }}
          >
            {typeMeta.shortLabel}
          </span>
        )
      )}
    </div>
  );
}

/**
 * Modal for capturing or editing Defensive Contribution Details.
 * Both 'capture' and 'edit' modes use the exact same unified 1-tap option grid
 * so recorded data stays clean and consistent.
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
  if (!isOpen) return null;

  const isCapture = mode === 'capture';
  const hasAny = Boolean(initialDCType || initialDCHighlight);
  const includeHighlights = showHighlights || Boolean(initialDCHighlight);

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
          if (isCapture && onSkip) onSkip();
          else if (onClose) onClose();
        }
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: '420px',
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
              if (isCapture && onSkip) onSkip();
              else if (onClose) onClose();
            }}
            className="btn-icon"
            title={isCapture ? 'Skip' : 'Close'}
          >
            <X size={20} />
          </button>
        </div>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: '0.15rem', marginBottom: '0.85rem' }}>
          <div className="goal-details-section" style={{ marginBottom: 0 }}>
            <div className="goal-details-section-label">
              {isCapture ? 'Tap Action to Save' : 'Tap Action to Update'}
            </div>
            <div className="goal-detail-pill-grid cols-2">
              {DC_TYPES.map((item) => {
                const isSelected = !isCapture && !initialDCHighlight && initialDCType === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`goal-detail-pill ${isSelected ? 'selected' : ''}`}
                    style={
                      isSelected
                        ? { borderColor: item.color, background: `${item.color}18`, color: item.color }
                        : undefined
                    }
                    onClick={() => onSave({ dc_type: item.key, dc_highlight: null })}
                  >
                    {item.label}
                  </button>
                );
              })}
              {includeHighlights &&
                DC_HIGHLIGHTS.map((item) => {
                  const isSelected = !isCapture && initialDCHighlight === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`goal-detail-pill ${isSelected ? 'selected' : ''}`}
                      style={
                        isSelected
                          ? { borderColor: item.color, background: `${item.color}24`, color: item.color }
                          : { borderColor: `${item.color}55`, background: `${item.color}0d`, color: item.color }
                      }
                      onClick={() =>
                        onSave({
                          dc_type: item.impliedType || null,
                          dc_highlight: item.key
                        })
                      }
                    >
                      ★ {item.label}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', borderTop: '1px solid var(--color-border-light)', paddingTop: '0.75rem' }}>
          {isCapture ? (
            <button type="button" className="btn btn-secondary" style={{ width: '100%' }} onClick={onSkip}>
              Skip (Log Plain DC)
            </button>
          ) : (
            <>
              {hasAny && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ width: 'auto', marginRight: 'auto', color: 'var(--color-danger)' }}
                  onClick={() => onSave({ dc_type: null, dc_highlight: null })}
                >
                  Clear Tag
                </button>
              )}
              <button type="button" className="btn btn-secondary" style={{ width: 'auto' }} onClick={onClose}>
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
