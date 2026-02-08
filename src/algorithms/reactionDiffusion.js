const PRESETS = {
  coral: { feed: 0.055, kill: 0.062 },
  spots: { feed: 0.035, kill: 0.065 },
  stripes: { feed: 0.02, kill: 0.05 },
  chaos: { feed: 0.09, kill: 0.059 },
  maze: { feed: 0.029, kill: 0.057 }
}

export class ReactionDiffusion {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.size = width * height
    this.gridA = new Float32Array(this.size)
    this.gridB = new Float32Array(this.size)
    this.nextA = new Float32Array(this.size)
    this.nextB = new Float32Array(this.size)
    this.reset('center')
  }

  static presets() {
    return PRESETS
  }

  reset(initial = 'center') {
    this.gridA.fill(1)
    this.gridB.fill(0)

    if (initial === 'random') {
      for (let i = 0; i < this.size * 0.035; i++) {
        const idx = (Math.random() * this.size) | 0
        this.gridB[idx] = 1
      }
    } else if (initial === 'grid') {
      const step = Math.max(8, (this.width / 18) | 0)
      for (let y = step; y < this.height - step; y += step) {
        for (let x = step; x < this.width - step; x += step) {
          this.seedAt(x, y, 5, 1)
        }
      }
    } else {
      this.seedAt(this.width / 2, this.height / 2, Math.min(this.width, this.height) / 12, 1)
    }
  }

  seedAt(cx, cy, radius = 8, amount = 1, erase = false) {
    const r2 = radius * radius
    for (let y = Math.max(1, (cy - radius) | 0); y < Math.min(this.height - 1, (cy + radius) | 0); y++) {
      for (let x = Math.max(1, (cx - radius) | 0); x < Math.min(this.width - 1, (cx + radius) | 0); x++) {
        const dx = x - cx
        const dy = y - cy
        if (dx * dx + dy * dy > r2) continue
        const idx = x + y * this.width
        if (erase) {
          this.gridB[idx] = Math.max(0, this.gridB[idx] - amount * 0.2)
          this.gridA[idx] = Math.min(1, this.gridA[idx] + amount * 0.2)
        } else {
          this.gridB[idx] = Math.min(1, this.gridB[idx] + amount * 0.2)
          this.gridA[idx] = Math.max(0, this.gridA[idx] - amount * 0.2)
        }
      }
    }
  }

  step({ feed, kill, diffusionA, diffusionB, deltaTime }) {
    const w = this.width
    const h = this.height
    for (let y = 1; y < h - 1; y++) {
      const yw = y * w
      for (let x = 1; x < w - 1; x++) {
        const idx = x + yw
        const a = this.gridA[idx]
        const b = this.gridB[idx]
        const lapA = this.#laplace(this.gridA, x, y)
        const lapB = this.#laplace(this.gridB, x, y)
        const reaction = a * b * b

        const nextA = a + (diffusionA * lapA - reaction + feed * (1 - a)) * deltaTime
        const nextB = b + (diffusionB * lapB + reaction - (kill + feed) * b) * deltaTime

        this.nextA[idx] = clamp01(nextA)
        this.nextB[idx] = clamp01(nextB)
      }
    }
    ;[this.gridA, this.nextA] = [this.nextA, this.gridA]
    ;[this.gridB, this.nextB] = [this.nextB, this.gridB]
  }

  render(ctx, colorScheme = 'grayscale') {
    const imageData = ctx.createImageData(this.width, this.height)
    const px = imageData.data
    for (let i = 0; i < this.size; i++) {
      const t = clamp01(this.gridA[i] - this.gridB[i])
      const [r, g, b] = this.#color(t, colorScheme, this.gridA[i], this.gridB[i])
      const k = i * 4
      px[k] = r
      px[k + 1] = g
      px[k + 2] = b
      px[k + 3] = 255
    }
    ctx.putImageData(imageData, 0, 0)
  }

  getPatternData() {
    const data = new Float32Array(this.size)
    for (let i = 0; i < this.size; i++) {
      data[i] = clamp01(this.gridA[i] - this.gridB[i])
    }
    return { width: this.width, height: this.height, data }
  }

  #laplace(grid, x, y) {
    const w = this.width
    const c = grid[x + y * w]
    const n = grid[x + (y - 1) * w]
    const s = grid[x + (y + 1) * w]
    const e = grid[x + 1 + y * w]
    const ww = grid[x - 1 + y * w]
    const ne = grid[x + 1 + (y - 1) * w]
    const nw = grid[x - 1 + (y - 1) * w]
    const se = grid[x + 1 + (y + 1) * w]
    const sw = grid[x - 1 + (y + 1) * w]

    return 0.2 * (n + s + e + ww) + 0.05 * (ne + nw + se + sw) - c
  }

  #color(t, scheme, a, b) {
    if (scheme === 'heatmap') {
      return [Math.floor(255 * t), Math.floor(255 * (1 - Math.abs(2 * t - 1))), Math.floor(255 * (1 - t))]
    }
    if (scheme === 'debug') {
      return [Math.floor(a * 255), Math.floor(b * 255), 200]
    }
    return [Math.floor(t * 255), Math.floor(t * 255), Math.floor(t * 255)]
  }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v))
}
