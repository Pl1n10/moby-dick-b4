import { PEAR } from './pear.js'
import { dropPears } from './Snow.jsx'

// String of lights along the top of the page: one tile = one swag of wire with
// six bulbs and a pear at its lowest point. Clicking a pear shakes a few more
// off the tree. Purely decorative, so hidden from assistive tech.
const TILE = 240
const TILES = Array.from({ length: 22 }, (_, i) => i) // enough for a 5K screen; the rest is clipped
const COLORS = ['#ff5f56', '#ffc93c', '#4cc38a', '#5aa9ff']
const BULBS = [20, 52, 84, 156, 188, 220]

// Height of the wire (quadratic from 3 to 3, control point at 25) at x.
const wireY = (x) => { const t = x / TILE; return 3 + 44 * t * (1 - t) }

export default function Garland() {
  return (
    <div aria-hidden="true" style={{ display: 'flex', height: '48px', overflow: 'hidden' }}>
      {TILES.map(tile => (
        <svg key={tile} width={TILE} height="48" viewBox={`0 0 ${TILE} 48`} style={{ flexShrink: 0, display: 'block' }}>
          <path d={`M0 3Q${TILE / 2} 25 ${TILE} 3`} fill="none" stroke="var(--xmas-wire)" strokeWidth="1.5" />
          {BULBS.map((x, i) => {
            const n = tile * BULBS.length + i
            const color = COLORS[n % COLORS.length]
            const y = wireY(x)
            return (
              <g key={x}>
                <rect x={x - 2} y={y - 1} width="4" height="5" rx="1" fill="var(--xmas-wire)" />
                <g className="xmas-bulb" style={{ animationDelay: `${-(n % 4) * 0.7}s` }}>
                  <circle cx={x} cy={y + 9} r="9" fill={color} opacity="0.22" />
                  <ellipse cx={x} cy={y + 9} rx="3.8" ry="5.5" fill={color} />
                </g>
              </g>
            )
          })}
          <g className="xmas-pear" transform={`translate(${TILE / 2 - 12} 13)`}
            onClick={e => dropPears(e.clientX, e.clientY)}>
            <rect width="24" height="30" fill="transparent" />
            {PEAR.map(p => <path key={p.d} d={p.d} fill={p.fill} />)}
          </g>
        </svg>
      ))}
    </div>
  )
}
