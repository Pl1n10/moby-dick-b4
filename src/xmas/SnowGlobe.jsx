import { useState } from 'react'
import { PEAR } from './pear.js'
import { dropPears } from './Snow.jsx'

// Snow globe standing on the footer line, after the company's 2026 Christmas
// card: night, mountains, firs — and a pear tree. Clicking it shakes it.
const FLAKES = [[42, 40], [58, 24], [74, 38], [96, 26], [112, 44], [34, 62], [52, 54], [88, 18], [104, 62], [66, 14], [120, 66], [80, 52]]
const PEARS = [[60, 50], [78, 46], [69, 62], [87, 61], [52, 64]]

const Fir = ({ x, y, s }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M0 -30L9 -14H5L12 0H-12L-5 -14H-9Z" fill="#1f5a4a" />
    <path d="M0 -30L4.5 -22L0 -20L-4.5 -22Z" fill="#eaf3ff" />
  </g>
)

export default function SnowGlobe() {
  const [shake, setShake] = useState(0)
  const onClick = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    setShake(n => n + 1)
    dropPears(box.left + box.width / 2, box.top + 20)
  }
  return (
    <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'flex-end', padding: '24px 48px 0', marginBottom: '-40px' }}>
      {/* key: remounts on every click, so the shake animation starts again */}
      <svg key={shake} className={shake ? 'xmas-globe xmas-globe-shake' : 'xmas-globe'} data-testid="xmas-globe"
        onClick={onClick} width="150" height="166" viewBox="0 0 150 166" style={{ display: 'block' }}>
        <defs>
          <clipPath id="xmas-globe-clip"><circle cx="75" cy="72" r="66" /></clipPath>
          <linearGradient id="xmas-globe-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#07133a" /><stop offset="1" stopColor="#2459c4" />
          </linearGradient>
        </defs>
        <g clipPath="url(#xmas-globe-clip)">
          <rect width="150" height="140" fill="url(#xmas-globe-sky)" />
          <path d="M5 102L38 64L54 80L82 48L108 78L120 68L150 102Z" fill="#6f8fc4" />
          <path d="M38 64L46 72L39 75L31 72ZM82 48L93 61L84 65L72 59Z" fill="#f4f9ff" />
          <Fir x={26} y={106} s={1} />
          <Fir x={124} y={106} s={1.1} />
          <ellipse cx="75" cy="128" rx="90" ry="28" fill="#eaf3ff" />
          <path d="M71 110L73 78H77L79 110Z" fill="#7a5230" />
          <circle cx="60" cy="62" r="17" fill="#2f7d4f" />
          <circle cx="90" cy="62" r="17" fill="#2f7d4f" />
          <circle cx="75" cy="50" r="19" fill="#39925d" />
          {PEARS.map(([x, y]) => (
            <g key={`${x}-${y}`} transform={`translate(${x} ${y}) scale(0.5)`}>
              {PEAR.map(p => <path key={p.d} d={p.d} fill={p.fill} />)}
            </g>
          ))}
          {FLAKES.map(([x, y], i) => (
            <circle key={i} className="xmas-globe-flake" cx={x} cy={y} r={i % 3 ? 1.2 : 1.8} fill="#fff"
              style={{ animationDelay: `${-i * 0.5}s` }} />
          ))}
        </g>
        <circle cx="75" cy="72" r="66" fill="none" stroke="#9cc4ff" strokeWidth="1.5" opacity="0.8" />
        <path d="M26 46C33 31 45 21 59 17" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
        <path d="M30 132H120L128 158Q128 166 120 166H30Q22 166 22 158Z" fill="#1b2030" />
        <path d="M30 132H120L121.5 137H28.5Z" fill="#39415a" />
        <text x="75" y="155" textAnchor="middle" fontSize="11" fontWeight="600" letterSpacing="1" fill="#f4f9ff" fontFamily="'IBM Plex Sans', sans-serif">BUONE FESTE</text>
      </svg>
    </div>
  )
}
