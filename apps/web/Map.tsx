import { grid, edges, zones } from '../../data/demo/grid'
import type { Task } from '@gali/planner'
import { useState } from 'react'
import { Plus, Minus, LocateFixed } from 'lucide-react'
export default function MapView({
  path = [],
  stops = [],
  tasks = [],
  selected,
  onPick,
  home = false,
}: {
  path?: number[]
  stops?: Task[]
  tasks?: Task[]
  selected?: number
  onPick?: (node: number) => void
  home?: boolean
}) {
  const [zoom, setZoom] = useState(1)
  const focus = grid[selected ?? 14] ?? grid[14]
  const w = 820 / zoom,
    h = 512 / zoom
  return (
    <div className="geo">
      <svg
        role="img"
        aria-label="Illustrative street network. Use the list for all checkpoints."
        viewBox={
          Math.min(820 - w, Math.max(0, focus.x - w / 2)) +
          ' ' +
          Math.min(512 - h, Math.max(0, focus.y - h / 2)) +
          ' ' +
          w +
          ' ' +
          h
        }
        width="100%"
      >
        <defs>
          <pattern
            id="blocks"
            width="122"
            height="108"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-7)"
          >
            <rect width="122" height="108" fill="#f8f6ee" />
            {[0, 1, 2].map((i) =>
              [0, 1].map((j) => (
                <g
                  key={i + '-' + j}
                  transform={
                    'translate(' + (3 + i * 40) + ' ' + (2 + j * 54) + ')'
                  }
                >
                  <rect width="36" height="49" rx="3" fill="#eae7dd" />
                  <path d="M4 7h26v10H17v19H4ZM22 23h8v21h-8" fill="#dddcd3" />
                </g>
              )),
            )}
          </pattern>
          <filter id="shadow">
            <feDropShadow dx="0" dy="3" stdDeviation="3" floodOpacity=".22" />
          </filter>
        </defs>
        <rect width="820" height="512" fill="url(#blocks)" />
        <path
          d="M0 0H169L125 113L23 154H0ZM98 316L222 295L243 372L104 394ZM370 92L469 101L457 182L387 171ZM556 365L614 372L648 464L518 484Z"
          fill="#c3ddbf"
        />
        <path
          d="M760 -10Q672 87 735 175T749 326Q672 423 733 524H830V-10Z"
          fill="#9fcfdd"
          stroke="#c0e4ef"
          strokeWidth="14"
        />
        <path
          d="M0 246L200 229L535 260L742 238M254 0L246 139L266 292L244 512M496 0L499 512"
          stroke="#819c95"
          strokeWidth="1.6"
          strokeDasharray="5 5"
          fill="none"
        />
        {['#d1cbbd', '#fffdf8'].map((c, k) => (
          <g key={c} stroke={c} strokeLinecap="round">
            {edges
              .filter((e) => e.to > e.from)
              .map(({ from: i, to: j }) => (
                <line
                  key={i + '-' + j}
                  x1={grid[i].x}
                  x2={grid[j].x}
                  y1={grid[i].y}
                  y2={grid[j].y}
                  strokeWidth={
                    (i === 12 || i === 13 || i === 14 || i === 15 || i === 16
                      ? 16
                      : 11) -
                    k * 3
                  }
                />
              ))}
          </g>
        ))}
        {zones.map((z, i) => (
          <text
            key={i}
            x={124 + 239 * (i % 3)}
            y={i < 3 ? 141 : 351}
            textAnchor="middle"
            fill="#63716b"
            stroke="#f5f3ed"
            strokeWidth={5}
            paintOrder="stroke"
            style={{ fontWeight: 700, fontSize: 14, letterSpacing: 2 }}
          >
            {z.name.toUpperCase()}
          </text>
        ))}
        <text
          x="782"
          y="245"
          transform="rotate(82 782 245)"
          textAnchor="middle"
          fill="#356f85"
          fontSize="15"
          fontStyle="italic"
        >
          River
        </text>
        {['white', '#097f73'].map((color, i) => (
          <polyline
            key={i}
            points={path.map((n) => grid[n].x + ',' + grid[n].y).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={i ? 6 : 11}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
        {grid.map(({ x, y, node, name }) => {
          const t = tasks.find((t) => t.node === node),
            index = stops.findIndex((s) => s.node === node),
            is = index >= 0,
            audit = t?.kind === 'audit',
            color = is
              ? '#075d56'
              : audit
                ? '#bc7921'
                : t
                  ? '#cb563e'
                  : '#9aab9e'
          return (
            <g
              key={node}
              transform={'translate(' + x + ' ' + y + ')'}
              onClick={() => onPick?.(node)}
              style={{ cursor: onPick ? 'pointer' : 'default' }}
            >
              <title>{name}</title>
              {selected === node && (
                <circle
                  r="29"
                  fill="none"
                  stroke="#122f36"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
              )}
              {is ? (
                <g filter="url(#shadow)">
                  <circle r="17" fill={color} stroke="white" strokeWidth="3" />
                  <text
                    y="6"
                    fill="white"
                    fontWeight="700"
                    fontSize="17"
                    textAnchor="middle"
                  >
                    {index + 1}
                  </text>
                </g>
              ) : (
                <circle
                  r={t ? 9 : 4}
                  fill={audit ? '#ffdc94' : color}
                  stroke={audit ? color : 'white'}
                  strokeWidth="3"
                />
              )}
              <circle r="22" fill="transparent" />
            </g>
          )
        })}
        <g transform="translate(35 44)">
          <path d="M0 -15L8 10L0 5L-8 10Z" fill="#193e47" />
          <text
            y="24"
            textAnchor="middle"
            fontWeight="700"
            fontSize="12"
            fill="#193e47"
          >
            N
          </text>
        </g>
      </svg>
      {!home && (
        <div className="zoom">
          <button
            aria-label="Zoom in"
            onClick={() => setZoom(Math.min(2.5, zoom + 0.5))}
          >
            <Plus />
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => setZoom(Math.max(1, zoom - 0.5))}
          >
            <Minus />
          </button>
          <button aria-label="Reset map" onClick={() => setZoom(1)}>
            <LocateFixed />
          </button>
        </div>
      )}
      <div className="legend">
        <span>● Route</span>
        <span>● Report</span>
        <span>◉ Coverage gap</span>
      </div>
    </div>
  )
}
