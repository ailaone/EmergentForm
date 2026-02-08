const TAU = Math.PI * 2

export class DifferentialGrowth {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.points = []
    this.reset('circle')
  }

  reset(shape = 'circle') {
    this.points.length = 0
    const cx = this.width * 0.5
    const cy = this.height * 0.5

    if (shape === 'line') {
      for (let i = 0; i < 42; i++) {
        this.points.push({ x: this.width * 0.2 + i * 7, y: cy })
      }
    } else if (shape === 'spiral') {
      for (let i = 0; i < 160; i++) {
        const t = i / 14
        const r = 2 + i * 0.7
        this.points.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r })
      }
    } else if (shape === 'polygon') {
      const sides = 6 + ((Math.random() * 4) | 0)
      const radius = Math.min(this.width, this.height) * 0.2
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * TAU
        this.points.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius })
      }
      this.#subdivide(4)
    } else {
      const radius = Math.min(this.width, this.height) * 0.18
      const count = 90
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU
        this.points.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius })
      }
    }
  }

  seedAt(x, y, radius = 8, amount = 1, erase = false) {
    if (erase) {
      this.points = this.points.filter((p) => (p.x - x) ** 2 + (p.y - y) ** 2 > radius ** 2)
      if (this.points.length < 8) this.reset('circle')
      return
    }
    const additions = Math.max(3, (amount * 6) | 0)
    for (let i = 0; i < additions; i++) {
      const a = Math.random() * TAU
      const r = Math.random() * radius
      this.points.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r })
    }
  }

  step({ growthRate, minEdgeLength, maxEdgeLength, repulsionRadius, repulsionStrength, centerAttraction, behavior }) {
    if (this.points.length < 3) return
    this.#applyRepulsion(repulsionRadius, repulsionStrength)
    this.#applySmoothing(growthRate, behavior)
    this.#applyCenter(centerAttraction)
    this.#edgeRefine(minEdgeLength, maxEdgeLength)
    this.#boundPoints()
  }

  render(ctx, colorScheme = 'grayscale', showGrid = false) {
    ctx.clearRect(0, 0, this.width, this.height)
    ctx.fillStyle = colorScheme === 'heatmap' ? '#061225' : '#111'
    ctx.fillRect(0, 0, this.width, this.height)

    if (showGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,0.08)'
      ctx.lineWidth = 1
      for (let x = 0; x < this.width; x += 32) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, this.height)
        ctx.stroke()
      }
      for (let y = 0; y < this.height; y += 32) {
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(this.width, y)
        ctx.stroke()
      }
    }

    if (this.points.length === 0) return

    ctx.beginPath()
    ctx.moveTo(this.points[0].x, this.points[0].y)
    for (let i = 1; i < this.points.length; i++) {
      const p = this.points[i]
      ctx.lineTo(p.x, p.y)
    }
    ctx.closePath()
    ctx.strokeStyle = colorScheme === 'heatmap' ? '#ff8a48' : '#efefef'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = colorScheme === 'debug' ? 'rgba(80,170,255,0.5)' : 'rgba(255,255,255,0.12)'
    ctx.fill()
  }

  getPatternData() {
    const offscreen =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(this.width, this.height)
        : Object.assign(document.createElement('canvas'), { width: this.width, height: this.height })
    const octx = offscreen.getContext('2d')
    this.render(octx, 'grayscale', false)
    const pixels = octx.getImageData(0, 0, this.width, this.height).data
    const data = new Float32Array(this.width * this.height)
    for (let i = 0; i < data.length; i++) data[i] = pixels[i * 4] / 255
    return { width: this.width, height: this.height, data }
  }

  #applyRepulsion(radius, strength) {
    const r2 = radius * radius
    for (let i = 0; i < this.points.length; i++) {
      const p = this.points[i]
      let fx = 0
      let fy = 0
      for (let j = 0; j < this.points.length; j++) {
        if (i === j) continue
        const q = this.points[j]
        const dx = p.x - q.x
        const dy = p.y - q.y
        const d2 = dx * dx + dy * dy
        if (d2 < 1e-6 || d2 > r2) continue
        const f = ((radius - Math.sqrt(d2)) / radius) * strength
        fx += (dx / Math.sqrt(d2)) * f
        fy += (dy / Math.sqrt(d2)) * f
      }
      p.x += fx
      p.y += fy
    }
  }

  #applySmoothing(growthRate, behavior) {
    const next = []
    for (let i = 0; i < this.points.length; i++) {
      const prev = this.points[(i - 1 + this.points.length) % this.points.length]
      const cur = this.points[i]
      const nxt = this.points[(i + 1) % this.points.length]
      const tx = (prev.x + nxt.x) * 0.5 - cur.x
      const ty = (prev.y + nxt.y) * 0.5 - cur.y
      let mod = 1
      if (behavior === 'noise') {
        mod = 0.5 + 0.5 * Math.sin(i * 0.13 + performance.now() * 0.002)
      } else if (behavior === 'edge') {
        mod = Math.abs(tx) + Math.abs(ty) > 3 ? 1.3 : 0.6
      } else if (behavior === 'attractor') {
        const cx = this.width * 0.5
        const cy = this.height * 0.5
        const d = Math.hypot(cur.x - cx, cur.y - cy)
        mod = d > Math.min(this.width, this.height) * 0.24 ? 1.2 : 0.7
      }
      next.push({ x: cur.x + tx * growthRate * mod, y: cur.y + ty * growthRate * mod })
    }
    this.points = next
  }

  #applyCenter(attraction) {
    const cx = this.width * 0.5
    const cy = this.height * 0.5
    for (const p of this.points) {
      p.x += (cx - p.x) * attraction
      p.y += (cy - p.y) * attraction
    }
  }

  #edgeRefine(minEdgeLength, maxEdgeLength) {
    const out = []
    for (let i = 0; i < this.points.length; i++) {
      const a = this.points[i]
      const b = this.points[(i + 1) % this.points.length]
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      out.push(a)
      if (d > maxEdgeLength) {
        out.push({ x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 })
      }
    }

    this.points = out.filter((p, i) => {
      const prev = out[(i - 1 + out.length) % out.length]
      return Math.hypot(p.x - prev.x, p.y - prev.y) >= minEdgeLength || out.length < 16
    })
  }

  #boundPoints() {
    for (const p of this.points) {
      p.x = Math.max(2, Math.min(this.width - 2, p.x))
      p.y = Math.max(2, Math.min(this.height - 2, p.y))
    }
  }

  #subdivide(iterations) {
    for (let i = 0; i < iterations; i++) {
      const next = []
      for (let j = 0; j < this.points.length; j++) {
        const a = this.points[j]
        const b = this.points[(j + 1) % this.points.length]
        next.push(a, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 })
      }
      this.points = next
    }
  }
}
