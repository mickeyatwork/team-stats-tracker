import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';

const PITCH_SVG_LENGTH = 154; // 105m / 68m * 100 for true 1:1 pitch proportions
const RESULT_COLOURS = {
  scored: '#22c55e',
  saved: '#f59e0b',
  missed: '#ea580c',
  blocked: '#6366f1'
};

const VIEW_BOXES = {
  attacking: { minX: -1.5, minY: -10.5, width: 103, height: 89.5 },
  defensive: { minX: -1.5, minY: 75, width: 103, height: 86 },
  full: { minX: -1.5, minY: -10.5, width: 103, height: 171 }
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;
const HALF_DEFAULT_ZOOM = 1;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getDefaultPanForScope(scope, targetZoom) {
  if (scope === 'full' || targetZoom <= 1) return { x: 0, y: 0 };
  const vb = VIEW_BOXES[scope] || VIEW_BOXES.attacking;
  const zoomedW = vb.width / targetZoom;
  const zoomedH = vb.height / targetZoom;
  const centerX = Math.max(0, (vb.width - zoomedW) / 2);
  const y = scope === 'defensive' ? Math.max(0, vb.height - zoomedH) : 0;
  return { x: centerX, y };
}

/**
 * Interactive SVG pitch for marking shot locations.
 * Stores normalized full-pitch coordinates (0..100):
 * - x: 0 (left touchline) -> 50 (goal center) -> 100 (right touchline)
 * - y: 0 (attacking goal line) -> 50 (halfway line) -> 100 (own goal line)
 */
export default function PitchShotMap({
  value,
  onChange,
  existingShots = [],
  defaultScope = 'attacking',
  allowFullScroll = false,
  readOnly = false,
  scaleByXG = false,
  displayMode = 'pins', // 'pins' | 'heatmap' | 'zones'
  editMode = false,
  selectedShotId = null,
  onSelectShot = null,
  isRepositioning = false
}) {
  const svgRef = useRef(null);
  const wrapperRef = useRef(null);
  const didGestureRef = useRef(false);
  const pinchRef = useRef(null);
  const singlePanRef = useRef(null);
  const mouseDragRef = useRef(null);

  const initialScope = value && value.y > 50 && defaultScope === 'attacking' ? 'defensive' : defaultScope;
  const initialZoom = initialScope === 'full' ? 1 : HALF_DEFAULT_ZOOM;

  const [pitchScope, setPitchScope] = useState(initialScope);
  const [zoom, setZoom] = useState(initialZoom);
  const [pan, setPan] = useState(() => getDefaultPanForScope(initialScope, initialZoom));

  const isFull = pitchScope === 'full';
  const isDefensive = pitchScope === 'defensive';
  const baseViewBox = VIEW_BOXES[pitchScope] || VIEW_BOXES.attacking;

  const zoomedWidth = baseViewBox.width / zoom;
  const zoomedHeight = baseViewBox.height / zoom;
  const maxPanX = Math.max(0, baseViewBox.width - zoomedWidth);
  const maxPanY = Math.max(0, baseViewBox.height - zoomedHeight);

  const activeViewBox = {
    minX: baseViewBox.minX + clamp(pan.x, 0, maxPanX),
    minY: baseViewBox.minY + clamp(pan.y, 0, maxPanY),
    width: zoomedWidth,
    height: zoomedHeight
  };

  const stateRef = useRef({ pitchScope, zoom, pan, baseViewBox, activeViewBox });
  stateRef.current = { pitchScope, zoom, pan, baseViewBox, activeViewBox };

  const switchScope = (nextScope) => {
    const nextZoom = nextScope === 'full' ? 1 : HALF_DEFAULT_ZOOM;
    setPitchScope(nextScope);
    setZoom(nextZoom);
    setPan(getDefaultPanForScope(nextScope, nextZoom));
  };

  const adjustZoom = (delta) => {
    setZoom((prevZoom) => {
      const nextZoom = Number(clamp(prevZoom + delta, MIN_ZOOM, MAX_ZOOM).toFixed(2));
      if (nextZoom === 1) {
        setPan({ x: 0, y: 0 });
        return 1;
      }
      const prevW = baseViewBox.width / prevZoom;
      const prevH = baseViewBox.height / prevZoom;
      const nextW = baseViewBox.width / nextZoom;
      const nextH = baseViewBox.height / nextZoom;
      setPan((prevPan) => ({
        x: clamp(prevPan.x + (prevW - nextW) / 2, 0, Math.max(0, baseViewBox.width - nextW)),
        y: clamp(prevPan.y + (prevH - nextH) / 2, 0, Math.max(0, baseViewBox.height - nextH))
      }));
      return nextZoom;
    });
  };

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const onTouchStart = (e) => {
      const svg = svgRef.current;
      if (!svg) return;

      if (e.touches.length === 2) {
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const midX = (t1.clientX + t2.clientX) / 2;
        const midY = (t1.clientY + t2.clientY) / 2;
        const { zoom: curZoom, activeViewBox: curVB } = stateRef.current;
        pinchRef.current = {
          startDist: Math.max(dist, 1),
          startMidX: midX,
          startMidY: midY,
          startZoom: curZoom,
          startViewBox: curVB,
          rect: svg.getBoundingClientRect()
        };
        singlePanRef.current = null;
        didGestureRef.current = true;
      } else if (e.touches.length === 1) {
        const { zoom: curZoom, pan: curPan, activeViewBox: curVB } = stateRef.current;
        didGestureRef.current = false;
        pinchRef.current = null;
        if (curZoom > 1) {
          singlePanRef.current = {
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
            startPan: curPan,
            viewBox: curVB,
            rect: svg.getBoundingClientRect()
          };
        } else {
          singlePanRef.current = null;
        }
      }
    };

    const onTouchMove = (e) => {
      if (e.touches.length === 2 && pinchRef.current) {
        e.preventDefault();
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const curMidX = (t1.clientX + t2.clientX) / 2;
        const curMidY = (t1.clientY + t2.clientY) / 2;
        const { startDist, startMidX, startMidY, startZoom, startViewBox, rect } = pinchRef.current;
        const { baseViewBox: baseVB } = stateRef.current;

        if (!rect.width || !rect.height) return;

        const nextZoom = Number(clamp(startZoom * (dist / startDist), MIN_ZOOM, MAX_ZOOM).toFixed(2));
        const nextW = baseVB.width / nextZoom;
        const nextH = baseVB.height / nextZoom;

        const svgAnchorX = startViewBox.minX + ((startMidX - rect.left) / rect.width) * startViewBox.width;
        const svgAnchorY = startViewBox.minY + ((startMidY - rect.top) / rect.height) * startViewBox.height;

        const nextMinX = svgAnchorX - ((curMidX - rect.left) / rect.width) * nextW;
        const nextMinY = svgAnchorY - ((curMidY - rect.top) / rect.height) * nextH;

        setZoom(nextZoom);
        setPan({
          x: clamp(nextMinX - baseVB.minX, 0, Math.max(0, baseVB.width - nextW)),
          y: clamp(nextMinY - baseVB.minY, 0, Math.max(0, baseVB.height - nextH))
        });
        didGestureRef.current = true;
      } else if (e.touches.length === 1 && singlePanRef.current) {
        const { startX, startY, startPan, viewBox: vb, rect } = singlePanRef.current;
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (Math.hypot(dx, dy) > 6) {
          e.preventDefault();
          didGestureRef.current = true;
          if (!rect.width || !rect.height) return;
          const { baseViewBox: baseVB } = stateRef.current;
          const dxSvg = (dx / rect.width) * vb.width;
          const dySvg = (dy / rect.height) * vb.height;
          setPan({
            x: clamp(startPan.x - dxSvg, 0, Math.max(0, baseVB.width - vb.width)),
            y: clamp(startPan.y - dySvg, 0, Math.max(0, baseVB.height - vb.height))
          });
        }
      }
    };

    const onTouchEnd = (e) => {
      if (pinchRef.current && e.touches.length < 2) {
        pinchRef.current = null;
      }
      if (e.touches.length === 0) {
        singlePanRef.current = null;
      }
    };

    wrapper.addEventListener('touchstart', onTouchStart, { passive: true });
    wrapper.addEventListener('touchmove', onTouchMove, { passive: false });
    wrapper.addEventListener('touchend', onTouchEnd, { passive: true });

    return () => {
      wrapper.removeEventListener('touchstart', onTouchStart);
      wrapper.removeEventListener('touchmove', onTouchMove);
      wrapper.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  const handleMouseDown = (e) => {
    if (zoom <= 1 || e.button !== 0 || !svgRef.current) return;
    didGestureRef.current = false;
    mouseDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startPan: pan,
      viewBox: activeViewBox,
      rect: svgRef.current.getBoundingClientRect()
    };
  };

  const handleMouseMove = (e) => {
    if (!mouseDragRef.current) return;
    const { startX, startY, startPan, viewBox: vb, rect } = mouseDragRef.current;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > 5) {
      didGestureRef.current = true;
      if (!rect.width || !rect.height) return;
      const dxSvg = (dx / rect.width) * vb.width;
      const dySvg = (dy / rect.height) * vb.height;
      setPan({
        x: clamp(startPan.x - dxSvg, 0, maxPanX),
        y: clamp(startPan.y - dySvg, 0, maxPanY)
      });
    }
  };

  const handleMouseUp = () => {
    mouseDragRef.current = null;
  };

  const handlePointerSelect = (e) => {
    if (readOnly) return;
    if (didGestureRef.current) {
      didGestureRef.current = false;
      return;
    }

    if (editMode && !isRepositioning) return;

    const svg = svgRef.current;
    if (!svg || !onChange) return;

    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const svgX = activeViewBox.minX + ((e.clientX - rect.left) / rect.width) * activeViewBox.width;
    const svgY = activeViewBox.minY + ((e.clientY - rect.top) / rect.height) * activeViewBox.height;

    const pitchX = Number(clamp(svgX, 0, 100).toFixed(1));
    const pitchY = Number(clamp((svgY / PITCH_SVG_LENGTH) * 100, 0, 100).toFixed(1));

    onChange({ x: pitchX, y: pitchY });
  };

  const toSvgY = (pitchY) => (pitchY / 100) * PITCH_SVG_LENGTH;

  return (
    <div className="pitch-map-container">
      <div className="pitch-map-toolbar">
        <div className="pitch-view-toggle" role="group" aria-label="Pitch view">
          <button
            type="button"
            className={pitchScope === 'attacking' ? 'active' : ''}
            onClick={() => switchScope('attacking')}
          >
            Attacking
          </button>
          <button
            type="button"
            className={pitchScope === 'defensive' ? 'active' : ''}
            onClick={() => switchScope('defensive')}
          >
            Defensive
          </button>
          <button
            type="button"
            className={pitchScope === 'full' ? 'active' : ''}
            onClick={() => switchScope('full')}
          >
            Full
          </button>
        </div>
        <div className="pitch-zoom-controls" aria-label="Pitch zoom">
          <button
            type="button"
            onClick={() => adjustZoom(-0.5)}
            disabled={zoom <= MIN_ZOOM}
            title="Zoom out pitch"
            aria-label="Zoom out pitch"
          >
            <ZoomOut size={13} />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.5)}
            disabled={zoom >= MAX_ZOOM}
            title="Zoom in pitch"
            aria-label="Zoom in pitch"
          >
            <ZoomIn size={13} />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              className="pitch-zoom-reset"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              title="Reset pitch zoom to 1x"
            >
              <RotateCcw size={12} />
              <span>{zoom.toFixed(1)}x</span>
            </button>
          )}
        </div>
      </div>

      <div className="pitch-coord-row">
        <span className={`pitch-coord-readout ${editMode ? 'is-edit-mode' : ''}`}>
          {isRepositioning
            ? 'Tap anywhere on the pitch to move this shot'
            : editMode
              ? 'Edit mode — tap a shot marker to edit or remove'
              : readOnly
                ? (displayMode === 'heatmap'
                    ? 'Shot density heatmap · Pinch to zoom'
                    : displayMode === 'zones'
                      ? 'Shot distribution by zone · Pinch to zoom'
                      : onSelectShot
                        ? 'Tap any shot pin for details · Pinch to zoom'
                        : 'Pinch to zoom')
                : value
                  ? `X ${value.x}% · Y ${value.y}%`
                  : zoom > 1
                    ? 'Tap to mark shot · Drag with 1 finger to pan'
                    : 'Tap pitch to mark shot · Pinch to zoom'}
        </span>
      </div>

      <div
        ref={wrapperRef}
        className={`pitch-map-wrapper ${isFull ? 'is-full' : 'is-half'} ${allowFullScroll ? 'is-unclamped' : ''} ${zoom > 1 ? 'is-zoomed' : ''} ${editMode && !isRepositioning ? 'is-edit-mode' : ''}`}
      >
        <svg
          ref={svgRef}
          viewBox={`${activeViewBox.minX} ${activeViewBox.minY} ${activeViewBox.width} ${activeViewBox.height}`}
          onClick={handlePointerSelect}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className="pitch-svg"
          role="img"
          aria-label="Interactive football pitch shot map"
        >
          <defs>
            <clipPath id="pitch-field-clip">
              <rect x="0" y="0" width="100" height={PITCH_SVG_LENGTH} />
            </clipPath>
            <radialGradient id="shot-heat-spot" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#f97316" stopOpacity="0.6" />
              <stop offset="78%" stopColor="#facc15" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#facc15" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Grass background & alternating mowing stripes */}
          <rect x="0" y="0" width="100" height={PITCH_SVG_LENGTH} fill="#15803d" rx="1" />
          <g clipPath="url(#pitch-field-clip)" opacity="0.22">
            {Array.from({ length: 10 }).map((_, i) => (
              i % 2 === 0 ? (
                <rect
                  key={i}
                  x="0"
                  y={i * (PITCH_SVG_LENGTH / 10)}
                  width="100"
                  height={PITCH_SVG_LENGTH / 10}
                  fill="#16a34a"
                />
              ) : null
            ))}
          </g>

          {/* Attacking Goal Marker & Net (top, y < 0) */}
          <g pointerEvents="none">
            <rect
              x="33"
              y="-9.8"
              width="34"
              height="4.4"
              rx="2.2"
              fill="rgba(255,255,255,0.18)"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="0.4"
            />
            <text
              x="50"
              y="-6.8"
              textAnchor="middle"
              fill="#ffffff"
              fontSize="2.7"
              fontWeight="800"
              letterSpacing="0.35"
            >
              ↑ ATTACKING
            </text>
            <rect
              x="44.6"
              y="-4.2"
              width="10.8"
              height="4.2"
              fill="rgba(255,255,255,0.22)"
              stroke="#ffffff"
              strokeWidth="0.8"
            />
          </g>

          {/* Pitch Markings */}
          <g fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="0.65">
            {/* Outer boundary */}
            <rect x="0" y="0" width="100" height={PITCH_SVG_LENGTH} />

            {/* Halfway line & center circle */}
            <line x1="0" y1={PITCH_SVG_LENGTH / 2} x2="100" y2={PITCH_SVG_LENGTH / 2} />
            <circle cx="50" cy={PITCH_SVG_LENGTH / 2} r="13.45" />
            <circle cx="50" cy={PITCH_SVG_LENGTH / 2} r="0.8" fill="rgba(255,255,255,0.9)" />

            {/* Attacking Penalty Area (18-yard) & 6-yard Box */}
            <rect x="20.4" y="0" width="59.2" height="24.3" />
            <rect x="36.5" y="0" width="27" height="8.1" />
            <circle cx="50" cy="16.2" r="0.75" fill="rgba(255,255,255,0.9)" />
            <path d="M 39.2 24.3 A 13.45 13.45 0 0 0 60.8 24.3" />

            {/* Attacking Corner Arcs */}
            <path d="M 2.5 0 A 2.5 2.5 0 0 1 0 2.5" />
            <path d="M 97.5 0 A 2.5 2.5 0 0 0 100 2.5" />

            {/* Own Half Markings (visible in Defensive & Full Pitch modes) */}
            {(isFull || isDefensive) && (
              <>
                <rect x="20.4" y={PITCH_SVG_LENGTH - 24.3} width="59.2" height="24.3" />
                <rect x="36.5" y={PITCH_SVG_LENGTH - 8.1} width="27" height="8.1" />
                <circle cx="50" cy={PITCH_SVG_LENGTH - 16.2} r="0.75" fill="rgba(255,255,255,0.9)" />
                <path d={`M 39.2 ${PITCH_SVG_LENGTH - 24.3} A 13.45 13.45 0 0 1 60.8 ${PITCH_SVG_LENGTH - 24.3}`} />
                <path d={`M 0 ${PITCH_SVG_LENGTH - 2.5} A 2.5 2.5 0 0 1 2.5 ${PITCH_SVG_LENGTH}`} />
                <path d={`M 100 ${PITCH_SVG_LENGTH - 2.5} A 2.5 2.5 0 0 0 97.5 ${PITCH_SVG_LENGTH}`} />
                <rect
                  x="44.6"
                  y={PITCH_SVG_LENGTH}
                  width="10.8"
                  height="3.5"
                  fill="rgba(255,255,255,0.12)"
                  stroke="rgba(255,255,255,0.75)"
                  strokeWidth="0.7"
                />
              </>
            )}
          </g>

          {/* Existing Match Shots: Heatmap, Zones, or Pins */}
          {(() => {
            const mappedShots = existingShots.filter(
              (s) => typeof s.pitch_x === 'number' && typeof s.pitch_y === 'number'
            );

            if (readOnly && displayMode === 'heatmap') {
              const spotOpacity = Math.max(0.22, Math.min(0.65, 3.2 / Math.sqrt(Math.max(1, mappedShots.length))));
              const selectedPin = selectedShotId != null
                ? mappedShots.find((s) => String(s.id) === String(selectedShotId))
                : null;
              return (
                <g pointerEvents="none">
                  <g clipPath="url(#pitch-field-clip)">
                    {mappedShots.map((shot, idx) => (
                      <circle
                        key={shot.id || `heat-${idx}`}
                        cx={shot.pitch_x}
                        cy={toSvgY(shot.pitch_y)}
                        r="8.5"
                        fill="url(#shot-heat-spot)"
                        opacity={spotOpacity}
                      />
                    ))}
                  </g>
                  {selectedPin && (
                    <g>
                      <circle
                        cx={selectedPin.pitch_x}
                        cy={toSvgY(selectedPin.pitch_y)}
                        r="4.2"
                        fill="rgba(255,255,255,0.3)"
                        stroke="#ffffff"
                        strokeWidth="0.8"
                      />
                      <circle
                        cx={selectedPin.pitch_x}
                        cy={toSvgY(selectedPin.pitch_y)}
                        r="2.2"
                        fill={RESULT_COLOURS[selectedPin.result] || '#ffffff'}
                        stroke="#ffffff"
                        strokeWidth="0.85"
                      />
                    </g>
                  )}
                </g>
              );
            }

            if (readOnly && displayMode === 'zones') {
              const counts = {
                six_yard: { total: 0, scored: 0 },
                penalty_box: { total: 0, scored: 0 },
                wide_left: { total: 0, scored: 0 },
                wide_right: { total: 0, scored: 0 },
                edge_of_box: { total: 0, scored: 0 },
                long_range: { total: 0, scored: 0 },
                own_half: { total: 0, scored: 0 }
              };
              mappedShots.forEach((s) => {
                const { pitch_x: x, pitch_y: y, result } = s;
                let key = 'long_range';
                if (y > 50) key = 'own_half';
                else if (y <= 5.3 && x >= 36.5 && x <= 63.5) key = 'six_yard';
                else if (y <= 15.8 && x >= 20.4 && x <= 79.6) key = 'penalty_box';
                else if (y <= 15.8 && x < 20.4) key = 'wide_left';
                else if (y <= 15.8 && x > 79.6) key = 'wide_right';
                else if (y <= 25 && x >= 20.4 && x <= 79.6) key = 'edge_of_box';
                counts[key].total += 1;
                if (result === 'scored') counts[key].scored += 1;
              });
              const totalMapped = Math.max(1, mappedShots.length);
              const maxZone = Math.max(1, ...Object.values(counts).map((z) => z.total));
              const zoneRects = [
                { key: 'long_range', x: 0, y: 24.3, w: 100, h: 52.7, lx: 50, ly: 56 },
                { key: 'edge_of_box', x: 20.4, y: 24.3, w: 59.2, h: 14.2, lx: 50, ly: 31.8 },
                { key: 'wide_left', x: 0, y: 0, w: 20.4, h: 24.3, lx: 10.2, ly: 12.5 },
                { key: 'wide_right', x: 79.6, y: 0, w: 20.4, h: 24.3, lx: 89.8, ly: 12.5 },
                { key: 'penalty_box', x: 20.4, y: 0, w: 59.2, h: 24.3, lx: 50, ly: 16.8 },
                { key: 'six_yard', x: 36.5, y: 0, w: 27, h: 8.1, lx: 50, ly: 4.8 },
                ...(isFull || isDefensive
                  ? [{ key: 'own_half', x: 0, y: 77, w: 100, h: 77, lx: 50, ly: 115 }]
                  : [])
              ];
              return (
                <g pointerEvents="none">
                  {zoneRects.map((z) => {
                    const stat = counts[z.key];
                    const fillOpacity = stat.total > 0 ? 0.14 + (stat.total / maxZone) * 0.48 : 0.03;
                    const pct = Math.round((stat.total / totalMapped) * 100);
                    return (
                      <g key={z.key}>
                        <rect
                          x={z.x}
                          y={z.y}
                          width={z.w}
                          height={z.h}
                          fill={stat.total > 0 ? `rgba(234, 88, 12, ${fillOpacity.toFixed(2)})` : 'rgba(255,255,255,0.02)'}
                          stroke="rgba(255,255,255,0.32)"
                          strokeWidth="0.35"
                        />
                        {stat.total > 0 && (
                          <text
                            x={z.lx}
                            y={z.ly}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize={z.key === 'six_yard' || z.key === 'wide_left' || z.key === 'wide_right' ? '2.7' : '3.2'}
                            fontWeight="800"
                          >
                            {stat.total} ({pct}%){stat.scored > 0 ? ` · ${stat.scored}G` : ''}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            }

            return mappedShots.map((shot, idx) => {
              const color = RESULT_COLOURS[shot.result] || '#ffffff';
              const isSelected = selectedShotId != null && String(shot.id) === String(selectedShotId);
              const isEditInteractive = editMode && !isRepositioning && typeof onSelectShot === 'function';
              const isInteractive = (isEditInteractive || readOnly) && typeof onSelectShot === 'function';
              const cy = toSvgY(shot.pitch_y);
              const baseRadius = scaleByXG && typeof shot.xg === 'number'
                ? 1.45 + Math.min(shot.xg, 0.7) * 2.1
                : isEditInteractive
                  ? 2.2
                  : 1.9;
              const pinRadius = isSelected ? baseRadius + 0.5 : baseRadius;

              if (isRepositioning && isSelected) {
                return null;
              }

              return (
                <g
                  key={shot.id || `shot-${idx}`}
                  className={isEditInteractive ? 'pitch-shot-marker is-editable' : 'pitch-shot-marker'}
                  style={isInteractive ? { cursor: 'pointer' } : undefined}
                  onClick={
                    isInteractive
                      ? (e) => {
                          e.stopPropagation();
                          if (didGestureRef.current) {
                            didGestureRef.current = false;
                            return;
                          }
                          onSelectShot(shot);
                        }
                      : undefined
                  }
                >
                  {isInteractive && (
                    <circle
                      cx={shot.pitch_x}
                      cy={cy}
                      r="5.2"
                      fill="transparent"
                    />
                  )}
                  {(isEditInteractive || isSelected) && (
                    <circle
                      cx={shot.pitch_x}
                      cy={cy}
                      r={isSelected ? pinRadius + 1.4 : '3.3'}
                      fill={isSelected ? 'rgba(255, 255, 255, 0.32)' : 'rgba(255, 255, 255, 0.16)'}
                      stroke={isSelected ? '#ffffff' : 'rgba(255, 255, 255, 0.7)'}
                      strokeWidth={isSelected ? '0.75' : '0.45'}
                    />
                  )}
                  <circle
                    cx={shot.pitch_x}
                    cy={cy}
                    r={pinRadius}
                    fill={color}
                    stroke="#ffffff"
                    strokeWidth={isSelected ? '0.85' : '0.6'}
                    opacity={editMode && selectedShotId && !isSelected ? '0.55' : '0.92'}
                  />
                </g>
              );
            });
          })()}

          {/* Active Selected Shot Pin */}
          {value && (
            <g transform={`translate(${value.x}, ${toSvgY(value.y)})`}>
              <circle r="4.4" fill="rgba(255, 255, 255, 0.28)" stroke="#ffffff" strokeWidth="0.65" />
              <circle r="2.2" fill="#ea580c" stroke="#ffffff" strokeWidth="0.85" />
            </g>
          )}
        </svg>
      </div>

      {!isFull && (
        <button
          type="button"
          className="pitch-half-switch-bar"
          onClick={() => switchScope(isDefensive ? 'attacking' : 'defensive')}
        >
          {isDefensive ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
          <span>{isDefensive ? 'Switch to Attacking Half' : 'Switch to Defensive Half'}</span>
        </button>
      )}

      {existingShots.some((s) => typeof s.pitch_x === 'number') && (
        <div className="pitch-legend">
          <span><i style={{ background: RESULT_COLOURS.scored }} /> Goal</span>
          <span><i style={{ background: RESULT_COLOURS.saved }} /> Saved</span>
          <span><i style={{ background: RESULT_COLOURS.missed }} /> Missed</span>
          <span><i style={{ background: RESULT_COLOURS.blocked }} /> Blocked</span>
        </div>
      )}
    </div>
  );
}
