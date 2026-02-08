import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

const exporter = new GLTFExporter()

export function exportMeshToGLTF(mesh) {
  return new Promise((resolve) => {
    exporter.parse(
      mesh,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve({ data: result, mime: 'application/octet-stream', ext: 'glb' })
        } else {
          resolve({ data: JSON.stringify(result, null, 2), mime: 'application/json', ext: 'gltf' })
        }
      },
      (error) => {
        throw error
      },
      { binary: false }
    )
  })
}
