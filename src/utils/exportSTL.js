import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'

const exporter = new STLExporter()

export function exportMeshToSTL(mesh, binary = true) {
  return exporter.parse(mesh, { binary })
}
