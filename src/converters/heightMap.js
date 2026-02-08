import * as THREE from 'three'

export class HeightMapConverter {
  static generate(pattern, options) {
    const {
      heightScale = 10,
      baseThickness = 2,
      invert = false,
      smoothing = 1,
      resolution = 'medium'
    } = options

    const sample = samplePattern(pattern, resolution)
    let map = sample.data
    for (let i = 0; i < smoothing; i++) map = blur(map, sample.width, sample.height)

    const w = sample.width
    const h = sample.height
    const top = new Float32Array(w * h)
    for (let i = 0; i < top.length; i++) {
      top[i] = (invert ? 1 - map[i] : map[i]) * heightScale
    }

    const vertices = []
    const indices = []
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        vertices.push(x - w / 2, y - h / 2, top[x + y * w])
      }
    }

    const offset = vertices.length / 3
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        vertices.push(x - w / 2, y - h / 2, -baseThickness)
      }
    }

    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const tl = x + y * w
        const tr = x + 1 + y * w
        const bl = x + (y + 1) * w
        const br = x + 1 + (y + 1) * w
        indices.push(tl, tr, br, tl, br, bl)
      }
    }

    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const tl = x + y * w + offset
        const tr = x + 1 + y * w + offset
        const bl = x + (y + 1) * w + offset
        const br = x + 1 + (y + 1) * w + offset
        indices.push(tl, br, tr, tl, bl, br)
      }
    }

    stitchSides(indices, w, h, offset)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    return geo
  }
}

function stitchSides(indices, w, h, offset) {
  for (let x = 0; x < w - 1; x++) {
    let a = x
    let b = x + 1
    let c = x + offset
    let d = x + 1 + offset
    indices.push(a, b, d, a, d, c)

    a = x + (h - 1) * w
    b = x + 1 + (h - 1) * w
    c = a + offset
    d = b + offset
    indices.push(a, d, b, a, c, d)
  }

  for (let y = 0; y < h - 1; y++) {
    let a = y * w
    let b = (y + 1) * w
    let c = a + offset
    let d = b + offset
    indices.push(a, d, b, a, c, d)

    a = w - 1 + y * w
    b = w - 1 + (y + 1) * w
    c = a + offset
    d = b + offset
    indices.push(a, b, d, a, d, c)
  }
}

export function samplePattern(pattern, resolution = 'medium') {
  const ratio = resolution === 'low' ? 0.35 : resolution === 'high' ? 1 : 0.6
  const width = Math.max(24, Math.floor(pattern.width * ratio))
  const height = Math.max(24, Math.floor(pattern.height * ratio))
  const data = new Float32Array(width * height)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.floor((x / (width - 1)) * (pattern.width - 1))
      const sy = Math.floor((y / (height - 1)) * (pattern.height - 1))
      data[x + y * width] = pattern.data[sx + sy * pattern.width]
    }
  }

  return { width, height, data }
}

function blur(map, w, h) {
  const out = new Float32Array(map.length)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      let sum = 0
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          sum += map[x + ox + (y + oy) * w]
        }
      }
      out[x + y * w] = sum / 9
    }
  }
  return out
}
