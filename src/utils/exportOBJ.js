import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js'

const exporter = new OBJExporter()

export function exportMeshToOBJ(mesh) {
  return exporter.parse(mesh)
}
