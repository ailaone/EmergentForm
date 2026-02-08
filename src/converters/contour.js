import * as THREE from 'three'
import { samplePattern } from './heightMap.js'

export class ContourConverter {
  static generate(pattern, options) {
    const {
      contourLevels = 8,
      layerHeight = 1.5,
      wallThickness = 1.2,
      topCap = true,
      bottomCap = true,
      resolution = 'medium'
    } = options

    const sample = samplePattern(pattern, resolution)
    const merged = []
    const halfW = sample.width / 2
    const halfH = sample.height / 2

    for (let l = 1; l <= contourLevels; l++) {
      const threshold = l / (contourLevels + 1)
      const z = l * layerHeight
      for (let y = 0; y < sample.height; y += 2) {
        for (let x = 0; x < sample.width; x += 2) {
          const v = sample.data[x + y * sample.width]
          if (v < threshold) continue
          const geom = new THREE.BoxGeometry(1.8 + wallThickness, 1.8 + wallThickness, layerHeight)
          geom.translate(x - halfW, y - halfH, z)
          merged.push(geom)
        }
      }
    }

    if (!merged.length) {
      const fallback = new THREE.CylinderGeometry(8, 8, layerHeight, 24)
      fallback.rotateX(Math.PI * 0.5)
      return fallback
    }

    const geometry = mergeGeometries(merged)

    void topCap
    void bottomCap
    return geometry
  }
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
