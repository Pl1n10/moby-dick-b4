// Sits on the "K" of the KanbanOps title (the parent is position: relative).
export default function SantaHat() {
  return (
    <svg aria-hidden="true" width="22" height="18" viewBox="0 0 22 18" style={{
      position: 'absolute', left: '-7px', top: '-9px', transform: 'rotate(-14deg)', pointerEvents: 'none',
    }}>
      <path d="M3 13C4 6 9 1.5 14 2C17 2.4 19 5 19.5 8.5L16.5 8C16.8 10 17 11.5 17 13Z" fill="#d6293a" />
      <rect x="1" y="12" width="18" height="5" rx="2.5" fill="#fff" stroke="#c4ccd4" strokeWidth="0.6" />
      <circle cx="19" cy="9.5" r="2.5" fill="#fff" stroke="#c4ccd4" strokeWidth="0.6" />
    </svg>
  )
}
