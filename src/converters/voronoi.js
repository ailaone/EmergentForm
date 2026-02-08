import * as THREE from 'three'
import { samplePattern } from './heightMap.js'

export class VoronoiConverter {
  static generate(pattern, options) {
    const {
      seedDensity = 100,
      structureType = 'solid',
      extrudeHeight = 8,
      wallThickness = 1.2,
      resolution = 'medium'
    } = options

    const sample = samplePattern(pattern, resolution)
    const seeds = generateSeeds(sample, seedDensity)
    const pieces = []

    for (const s of seeds) {
      const local = sample.data[s.x + s.y * sample.width]
      const radius = Math.max(0.5, local * 2.6 + wallThickness * 0.4)
      const h = Math.max(0.4, extrudeHeight * (0.25 + 0.75 * local))
      const seg = structureType === 'frame' ? 6 : 10
      const cell = structureType === 'frame'
        ? new THREE.TorusGeometry(radius * 1.3, wallThickness * 0.2, 6, 10)
        : new THREE.CylinderGeometry(radius, radius * 0.7, h, seg)
      if (structureType === 'frame') {
        cell.rotateX(Math.PI / 2)
        cell.translate(s.x - sample.width / 2, s.y - sample.height / 2, h * 0.5)
      } else {
        cell.translate(s.x - sample.width / 2, s.y - sample.height / 2, h * 0.5)
      }
      pieces.push(cell)
    }

    return mergeGeometries(pieces)
  }
}

function generateSeeds(sample, count) {
  const seeds = []
  let tries = 0
  while (seeds.length < count && tries < count * 30) {
    const x = (Math.random() * sample.width) | 0
    const y = (Math.random() * sample.height) | 0
    const v = sample.data[x + y * sample.width]
    if (Math.random() < v + 0.1) seeds.push({ x, y })
    tries++
  }
  if (seeds.length < 8) {
    for (let i = 0; i < 8; i++) seeds.push({ x: (Math.random() * sample.width) | 0, y: (Math.random() * sample.height) | 0 })
  }
  return seeds
}

function mergeGeometries(geometries) {
  const merged = new THREE.BufferGeometry()
  const positions = []
  const indices = []
  let offset = 0

  for (const geo of geometries) {
    const p = geo.getAttribute('position').array
    for (let i = 0; i < p.length; i++) positions.push(p[i])
    const idx = geo.getIndex()?.array
    if (idx) {
      for (let i = 0; i < idx.length; i++) indices.push(idx[i] + offset)
    } else {
      for (let i = 0; i < p.length / 3; i++) indices.push(offset + i)
    }
    offset += p.length / 3
    geo.dispose()
  }

  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  merged.setIndex(indices)
  merged.computeVertexNormals()
  merged.computeBoundingBox()
  return merged
}
