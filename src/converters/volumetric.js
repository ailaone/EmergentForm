import * as THREE from 'three'
import { samplePattern } from './heightMap.js'

export class VolumetricConverter {
  static generate(pattern, options) {
    const {
      baseShape = 'sphere',
      inflationStrength = 1,
      segments = 32,
      smoothing = 3,
      resolution = 'medium'
    } = options

    const sample = samplePattern(pattern, resolution)
    let geometry
    if (baseShape === 'cylinder') {
      geometry = new THREE.CylinderGeometry(10, 10, 20, segments, Math.floor(segments * 0.75), true)
    } else if (baseShape === 'cube') {
      geometry = new THREE.BoxGeometry(18, 18, 18, segments / 2, segments / 2, segments / 2)
    } else {
      geometry = new THREE.IcosahedronGeometry(10, 4)
    }

    const pos = geometry.getAttribute('position')
    const normal = new THREE.Vector3()
    const vertex = new THREE.Vector3()

    for (let i = 0; i < pos.count; i++) {
      vertex.set(pos.getX(i), pos.getY(i), pos.getZ(i))
      normal.copy(vertex).normalize()
      const u = 0.5 + Math.atan2(normal.z, normal.x) / (Math.PI * 2)
      const v = 0.5 - Math.asin(normal.y) / Math.PI
      const sx = Math.max(0, Math.min(sample.width - 1, Math.floor(u * (sample.width - 1))))
      const sy = Math.max(0, Math.min(sample.height - 1, Math.floor(v * (sample.height - 1))))
      const value = sample.data[sx + sy * sample.width]
      const scale = 1 + (value - 0.5) * inflationStrength
      vertex.multiplyScalar(scale)
      pos.setXYZ(i, vertex.x, vertex.y, vertex.z)
    }

    for (let i = 0; i < smoothing; i++) laplacianSmooth(geometry)
    geometry.computeVertexNormals()
    geometry.computeBoundingBox()
    return geometry
  }
}

function laplacianSmooth(geometry) {
  const pos = geometry.getAttribute('position')
  const idx = geometry.getIndex()
  if (!idx) return

  const neighbors = Array.from({ length: pos.count }, () => new Set())
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i)
    const b = idx.getX(i + 1)
    const c = idx.getX(i + 2)
    neighbors[a].add(b).add(c)
    neighbors[b].add(a).add(c)
    neighbors[c].add(a).add(b)
  }

  const next = new Float32Array(pos.array.length)
  for (let i = 0; i < pos.count; i++) {
    const n = [...neighbors[i]]
    if (!n.length) continue
    let x = 0
    let y = 0
    let z = 0
    for (const j of n) {
      x += pos.getX(j)
      y += pos.getY(j)
      z += pos.getZ(j)
    }
    x /= n.length
    y /= n.length
    z /= n.length
    next[i * 3] = x * 0.4 + pos.getX(i) * 0.6
    next[i * 3 + 1] = y * 0.4 + pos.getY(i) * 0.6
    next[i * 3 + 2] = z * 0.4 + pos.getZ(i) * 0.6
  }

  pos.array.set(next)
  pos.needsUpdate = true
}
