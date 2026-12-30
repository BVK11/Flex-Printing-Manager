import React from 'react';
import { RotateCw } from 'lucide-react';
import { formatDimPair, formatInches } from '../../utils/units';
import { toNum } from '../../utils/format';
import { Badge } from '../ui/Badge';

/**
 * Visual SVG rectangular cut-layout preview (NEVER area-only!).
 * Renders:
 *  - Printed section (Blue)
 *  - Reusable rectangular leftover strip(s) (Green)
 *  - Optional scrap section(s) (Red)
 *  - Rotation indicator when job is rotated to fit
 */
export function CutLayoutPreview({
  sourceWidthIn,
  sourceLengthIn,
  printedWidthIn,
  printedLengthIn,
  remainders = [],
  scrapEntries = [],
  rotated = false,
  sourceLabel = 'Source Material',
  unit = 'feet',
  cutStrategy = 'vertical',
}) {
  const sW = Math.max(0.01, toNum(sourceWidthIn));
  const sL = Math.max(0.01, toNum(sourceLengthIn));
  const pW = Math.min(sW, Math.max(0, toNum(printedWidthIn)));
  const pL = Math.min(sL, Math.max(0, toNum(printedLengthIn)));

  // SVG canvas sizing preserving aspect ratio
  const maxW = 360;
  const maxH = 190;
  const scale = Math.min(maxW / sW, maxH / sL);
  const svgW = Math.max(120, Math.round(sW * scale));
  const svgH = Math.max(70, Math.round(sL * scale));

  const rectPW = Math.round(pW * scale);
  const rectPL = Math.round(pL * scale);

  // Position remainder rectangles cleanly in the guillotine split layout
  const remW = Math.max(0, svgW - rectPW);
  const remL = Math.max(0, svgH - rectPL);

  const renderedRemainders = [];
  if (remW > 1 && remL === 0) {
    renderedRemainders.push({
      x: rectPW,
      y: 0,
      w: remW,
      h: svgH,
      data: remainders[0],
    });
  } else if (remW === 0 && remL > 1) {
    renderedRemainders.push({
      x: 0,
      y: rectPL,
      w: svgW,
      h: remL,
      data: remainders[0],
    });
  } else if (remW > 1 && remL > 1) {
    if (cutStrategy === 'horizontal') {
      renderedRemainders.push({ x: 0, y: rectPL, w: svgW, h: remL, data: remainders[0] });
      renderedRemainders.push({ x: rectPW, y: 0, w: remW, h: rectPL, data: remainders[1] });
    } else {
      renderedRemainders.push({ x: rectPW, y: 0, w: remW, h: svgH, data: remainders[0] });
      renderedRemainders.push({ x: 0, y: rectPL, w: rectPW, h: remL, data: remainders[1] });
    }
  } else if (remainders.length > 0 && remW > 0) {
    renderedRemainders.push({ x: rectPW, y: 0, w: remW, h: rectPL || svgH, data: remainders[0] });
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div>
          <p className="text-xs font-semibold text-slate-800">{sourceLabel}</p>
          <p className="text-[11px] text-slate-500">
            Bounding section: {formatDimPair(sW, sL, unit)}
          </p>
        </div>
        {rotated && (
          <Badge variant="orange" className="gap-1">
            <RotateCw className="h-3 w-3" /> Rotated Fit
          </Badge>
        )}
      </div>

      <div className="flex justify-center py-2 overflow-x-auto">
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="rounded border border-slate-400 bg-white shadow-inner"
          aria-label="Rectangular cut layout preview"
        >
          {/* Printed Section */}
          <rect
            x={0}
            y={0}
            width={rectPW}
            height={rectPL}
            fill="#dbeafe"
            stroke="#2563eb"
            strokeWidth="2"
          />
          {rectPW >= 46 && rectPL >= 26 && (
            <text
              x={rectPW / 2}
              y={rectPL / 2 - 4}
              textAnchor="middle"
              fill="#1e3a8a"
              fontSize="10"
              fontWeight="700"
            >
              PRINT
            </text>
          )}
          {rectPW >= 54 && rectPL >= 40 && (
            <text
              x={rectPW / 2}
              y={rectPL / 2 + 9}
              textAnchor="middle"
              fill="#1d4ed8"
              fontSize="9"
            >
              {formatDimPair(pW, pL, unit)}
            </text>
          )}

          {/* Reusable Leftover Strip(s) */}
          {renderedRemainders.map((r, idx) => (
            <g key={idx}>
              <rect
                x={r.x}
                y={r.y}
                width={r.w}
                height={r.h}
                fill="#dcfce7"
                stroke="#16a34a"
                strokeWidth="1.5"
                strokeDasharray="4 2"
              />
              {r.w >= 44 && r.h >= 24 && r.data && (
                <text
                  x={r.x + r.w / 2}
                  y={r.y + r.h / 2 + 3}
                  textAnchor="middle"
                  fill="#166534"
                  fontSize="9"
                  fontWeight="600"
                >
                  {formatInches(r.data.width_in, unit)}×{formatInches(r.data.length_in, unit)}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Textual rectangular legend (accessible + exact numbers) */}
      <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-blue-100 border border-blue-600" />
          <span className="text-slate-700">
            Printed: <strong>{formatDimPair(pW, pL, unit)}</strong>
          </span>
        </div>

        {remainders.length > 0 ? (
          remainders.map((rem, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-green-100 border border-dashed border-green-600" />
              <span className="text-green-800">
                Leftover #{idx + 1}: <strong>{formatDimPair(rem.width_in, rem.length_in, unit)}</strong>
              </span>
            </div>
          ))
        ) : (
          <div className="flex items-center gap-1.5 text-slate-500">
            <span className="h-3 w-3 rounded-sm bg-slate-100 border border-slate-300" />
            <span>Exact cut (no reusable leftover)</span>
          </div>
        )}

        {scrapEntries.map((sc, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-sm bg-red-100 border border-red-500" />
            <span className="text-red-700">
              Scrap: <strong>{formatDimPair(sc.width_in, sc.length_in, unit)}</strong>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
