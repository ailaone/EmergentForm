import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js'

const simplifier = new SimplifyModifier()

export function optimizeGeometry(geometry, level = 'none') {
  if (level === 'none') return geometry
  const count = geometry.getAttribute('position')?.count || 0
  const ratio = level === 'low' ? 0.2 : level === 'medium' ? 0.45 : 0.65
  const remove = Math.floor(count * ratio)
  if (remove < 10 || remove >= count - 10) return geometry
  return simplifier.modify(geometry, remove)
}

export function manifoldCheck(geometry) {
  const index = geometry.getIndex()
  if (!index) return { ok: false, reason: 'No indexed faces to validate' }
  const edgeCounts = new Map()

  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i)
    const b = index.getX(i + 1)
    const c = index.getX(i + 2)
    bumpEdge(edgeCounts, a, b)
    bumpEdge(edgeCounts, b, c)
    bumpEdge(edgeCounts, c, a)
  }

  let bad = 0
  for (const v of edgeCounts.values()) {
    if (v !== 2) bad++
  }

  return bad === 0
    ? { ok: true, reason: 'Watertight edge count check passed' }
    : { ok: false, reason: `${bad} non-manifold edges detected` }
}

function bumpEdge(map, a, b) {
  const key = a < b ? `${a}_${b}` : `${b}_${a}`
  map.set(key, (map.get(key) || 0) + 1)
}
