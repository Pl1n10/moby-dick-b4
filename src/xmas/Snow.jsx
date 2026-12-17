import { useEffect, useRef } from 'react'
import { useTheme } from '../theme/theme.js'
import { PEAR } from './pear.js'

// Snow on a canvas that sits behind the board's text (z-index -1 inside App's
// isolated root), so rows stay readable. Now and then a pear comes down too.
// Nothing moves for who asked the OS for reduced motion; requestAnimationFrame
// stops by itself when the tab is in the background.

const BURST_EVENT = 'kanbanops:pears'
export const dropPears = (x, y) => window.dispatchEvent(new CustomEvent(BURST_EVENT, { detail: { x, y } }))

const rand = (a, b) => a + Math.random() * (b - a)
const MAX_PEARS = 60

export default function Snow() {
  const ref = useRef(null)
  const { theme } = useTheme()
  const flakeColor = theme === 'light' ? '#8fb3d1' : '#ffffff'

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const shapes = PEAR.map(p => ({ path: new Path2D(p.d), fill: p.fill }))
    let w, h, frame, last = performance.now(), nextPear = 3
    const pears = []

    const flake = (y) => ({ x: rand(0, w), y, r: rand(1, 3), v: rand(18, 50), phase: rand(0, 6.28) })
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const flakes = Array.from({ length: 90 }, () => flake(rand(0, h)))

    const onBurst = ({ detail }) => {
      for (let i = 0; i < 12 && pears.length < MAX_PEARS; i++) {
        pears.push({ x: detail.x, y: detail.y, vx: rand(-170, 170), vy: rand(-120, 80), g: 420, rot: 0, spin: rand(-4, 4), s: rand(0.6, 1) })
      }
    }

    const tick = (t) => {
      const dt = Math.min((t - last) / 1000, 0.05)
      last = t
      ctx.clearRect(0, 0, w, h)

      ctx.fillStyle = flakeColor
      ctx.globalAlpha = 0.55
      ctx.beginPath()
      for (const f of flakes) {
        f.y += f.v * dt
        f.phase += dt
        if (f.y > h + 4 || f.x > w + 20) Object.assign(f, flake(-4))
        const x = f.x + Math.sin(f.phase) * 12
        ctx.moveTo(x + f.r, f.y)
        ctx.arc(x, f.y, f.r, 0, 6.2832)
      }
      ctx.fill()

      nextPear -= dt
      if (nextPear <= 0) {
        nextPear = rand(5, 10)
        pears.push({ x: rand(20, w - 20), y: -30, vx: 0, vy: 45, g: 0, rot: rand(-0.5, 0.5), spin: rand(-0.6, 0.6), s: rand(0.6, 0.9) })
      }
      ctx.globalAlpha = 0.85
      for (let i = pears.length - 1; i >= 0; i--) {
        const p = pears[i]
        p.vy += p.g * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.spin * dt
        if (p.y > h + 40) { pears.splice(i, 1); continue }
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        ctx.scale(p.s, p.s)
        ctx.translate(-12, -15)
        for (const s of shapes) { ctx.fillStyle = s.fill; ctx.fill(s.path) }
        ctx.restore()
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    window.addEventListener('resize', resize)
    window.addEventListener(BURST_EVENT, onBurst)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener(BURST_EVENT, onBurst)
    }
  }, [flakeColor])

  return (
    <canvas ref={ref} aria-hidden="true" data-testid="xmas-snow" style={{
      position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: -1, pointerEvents: 'none',
      background: 'var(--xmas-glow)',
    }} />
  )
}
