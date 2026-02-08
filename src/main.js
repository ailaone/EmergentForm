import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GUI } from 'lil-gui'

import { ReactionDiffusion } from './algorithms/reactionDiffusion.js'
import { DifferentialGrowth } from './algorithms/differentialGrowth.js'
import { HeightMapConverter } from './converters/heightMap.js'
import { ContourConverter } from './converters/contour.js'
import { VolumetricConverter } from './converters/volumetric.js'
import { VoronoiConverter } from './converters/voronoi.js'
import { exportMeshToOBJ } from './utils/exportOBJ.js'
import { exportMeshToSTL } from './utils/exportSTL.js'
import { exportMeshToGLTF } from './utils/exportGLTF.js'
import { manifoldCheck, optimizeGeometry } from './utils/meshOptimizer.js'

const state = {
  algorithm: 'reactionDiffusion',
  preset: 'coral',
  initialCondition: 'center',
  dgInitialShape: 'circle',
  growthBehavior: 'uniform',

  feed: 0.055,
  kill: 0.062,
  diffusionA: 1,
  diffusionB: 0.5,
  deltaTime: 1,

  growthRate: 0.012,
  minEdgeLength: 3,
  maxEdgeLength: 10,
  repulsionRadius: 15,
  repulsionStrength: 0.09,
  centerAttraction: 0.015,

  conversionMode: 'heightMap',
  heightScale: 10,
  baseThickness: 2,
  invert: false,
  smoothing: 1,
  resolution: 'medium',

  contourLevels: 8,
  layerHeight: 1.5,
  wallThickness: 1.2,
  topCap: true,
  bottomCap: true,

  baseShape: 'sphere',
  inflationStrength: 1,
  segments: 32,

  seedDensity: 100,
  structureType: 'solid',
  extrudeHeight: 8,

  colorScheme: 'grayscale',
  showGrid: false,
  material: 'plastic',
  customColor: '#e5e5e5',
  roughness: 0.7,
  metalness: 0,
  lighting: 'studio',
  renderMode: 'shaded',
  sectionCut: false,
  autoRotate: false,

  isPlaying: true,
  iterationsPerFrame: 10,
  frameCount: 0,
  update3DEveryNFrames: 5,
  meshDecimation: 'none',
  manifoldCheck: true,

  brushEnabled: false,
  brushSize: 12,
  brushIntensity: 1,
  brushMode: 'add',

  targetExportSize: 100,
  units: 'mm'
}

state.scenePreset = 'coralRelief'

const builtInPresets = {
  coralRelief: {
    algorithm: 'reactionDiffusion',
    preset: 'coral',
    conversionMode: 'heightMap',
    heightScale: 12,
    baseThickness: 2,
    smoothing: 1
  },
  organicVessel: {
    algorithm: 'reactionDiffusion',
    preset: 'stripes',
    conversionMode: 'contour',
    contourLevels: 10,
    layerHeight: 1.4,
    wallThickness: 1.1
  },
  brainCoral: {
    algorithm: 'differentialGrowth',
    dgInitialShape: 'spiral',
    growthBehavior: 'noise',
    conversionMode: 'volumetric',
    baseShape: 'sphere',
    inflationStrength: 1.8,
    smoothing: 3
  },
  cellularScreen: {
    algorithm: 'reactionDiffusion',
    preset: 'spots',
    conversionMode: 'voronoi',
    seedDensity: 170,
    structureType: 'frame'
  }
}

const canvas2D = document.getElementById('pattern-canvas')
const ctx2D = canvas2D.getContext('2d', { willReadFrequently: true })
const canvas3D = document.getElementById('preview-canvas')
const overlay2D = document.getElementById('overlay-2d')
const overlay3D = document.getElementById('overlay-3d')
const meshStatusBadge = document.getElementById('mesh-status')
const brushIndicator = document.getElementById('brush-indicator')

const toastEl = document.getElementById('toast')
const presetInput = document.getElementById('preset-input')

const patternResolution = 512
canvas2D.width = patternResolution
canvas2D.height = patternResolution

const rd = new ReactionDiffusion(patternResolution, patternResolution)
const dg = new DifferentialGrowth(patternResolution, patternResolution)

const scene = new THREE.Scene()
scene.background = new THREE.Color(0x11161b)

let camera = createPerspectiveCamera()
let projectionType = 'perspective'

const renderer = new THREE.WebGLRenderer({ canvas: canvas3D, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.localClippingEnabled = true

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.target.set(0, 0, 0)

const ambient = new THREE.AmbientLight(0xffffff, 0.45)
const keyLight = new THREE.DirectionalLight(0xffffff, 0.95)
keyLight.position.set(14, 20, 10)
const fillLight = new THREE.DirectionalLight(0x99b9ff, 0.45)
fillLight.position.set(-10, 8, -12)
const rimLight = new THREE.DirectionalLight(0xffdda8, 0.35)
rimLight.position.set(0, 10, 16)
scene.add(ambient, keyLight, fillLight, rimLight)

const gridHelper = new THREE.GridHelper(70, 70, 0x557085, 0x253541)
gridHelper.position.y = -0.05
scene.add(gridHelper)

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(80, 80),
  new THREE.MeshStandardMaterial({ color: 0x111920, roughness: 1, metalness: 0 })
)
ground.rotation.x = -Math.PI * 0.5
ground.position.y = -0.1
ground.receiveShadow = true
scene.add(ground)

const sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)
let mesh3D = null

const perf = {
  fps: 0,
  frames: 0,
  lastFpsSample: performance.now(),
  meshMs: 0,
  warning: ''
}

let lastMeshFrame = 0
let regenPending = false
let regenTimer = 0
let lastRenderTime = performance.now()
let brushDown = false
let meshPolyCount = 0

setupUiActions()
setupGui()
applyHashState()
applyPreset(state.preset)
switchAlgorithm(state.algorithm, true)
updateLayout()
regenerateMesh()
animate()

function animate(now = performance.now()) {
  requestAnimationFrame(animate)
  const dt = Math.min(0.05, (now - lastRenderTime) / 1000)
  lastRenderTime = now

  if (state.isPlaying) {
    updateSimulation()
  }

  if (state.frameCount - lastMeshFrame >= state.update3DEveryNFrames && !regenPending) {
    scheduleMeshRegen()
  }

  controls.autoRotate = state.autoRotate
  controls.update()
  gridHelper.visible = state.showGrid
  renderer.render(scene, camera)

  updateFps(now, dt)
  updateOverlays()
}

function updateSimulation() {
  if (state.algorithm === 'reactionDiffusion') {
    for (let i = 0; i < state.iterationsPerFrame; i++) {
      rd.step(state)
    }
    rd.render(ctx2D, state.colorScheme)
  } else {
    for (let i = 0; i < state.iterationsPerFrame; i++) {
      dg.step({
        growthRate: state.growthRate,
        minEdgeLength: state.minEdgeLength,
        maxEdgeLength: state.maxEdgeLength,
        repulsionRadius: state.repulsionRadius,
        repulsionStrength: state.repulsionStrength,
        centerAttraction: state.centerAttraction,
        behavior: state.growthBehavior
      })
    }
    dg.render(ctx2D, state.colorScheme, state.showGrid)
  }

  state.frameCount++
}

function scheduleMeshRegen() {
  regenPending = true
  clearTimeout(regenTimer)
  regenTimer = setTimeout(() => {
    regenerateMesh()
    regenPending = false
  }, 150)
}

function regenerateMesh() {
  const start = performance.now()
  meshStatusBadge.textContent = 'Generating…'

  const pattern = state.algorithm === 'reactionDiffusion' ? rd.getPatternData() : dg.getPatternData()
  let geometry

  if (state.conversionMode === 'contour') {
    geometry = ContourConverter.generate(pattern, state)
  } else if (state.conversionMode === 'volumetric') {
    geometry = VolumetricConverter.generate(pattern, state)
  } else if (state.conversionMode === 'voronoi') {
    geometry = VoronoiConverter.generate(pattern, state)
  } else {
    geometry = HeightMapConverter.generate(pattern, state)
  }

  if (state.meshDecimation !== 'none') {
    geometry = optimizeGeometry(geometry, state.meshDecimation)
  }

  geometry.computeBoundingBox()
  const mat = applyRenderMode(getMaterial())
  const nextMesh = new THREE.Mesh(geometry, mat)
  centerMesh(nextMesh)

  if (mesh3D) {
    scene.remove(mesh3D)
    mesh3D.geometry.dispose()
    mesh3D.material.dispose()
  }
  mesh3D = nextMesh
  scene.add(mesh3D)

  meshPolyCount = geometry.getIndex() ? geometry.getIndex().count / 3 : geometry.getAttribute('position').count / 3
  perf.meshMs = performance.now() - start
  lastMeshFrame = state.frameCount

  if (state.manifoldCheck) {
    const check = manifoldCheck(geometry)
    meshStatusBadge.textContent = check.ok ? 'Manifold OK' : 'Non-manifold'
    meshStatusBadge.style.borderColor = check.ok ? 'var(--success)' : 'var(--warn)'
    if (!check.ok) perf.warning = check.reason
  } else {
    meshStatusBadge.textContent = 'Ready'
    meshStatusBadge.style.borderColor = 'var(--success)'
  }
}

function centerMesh(mesh) {
  mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox
  const center = new THREE.Vector3()
  box.getCenter(center)
  mesh.position.sub(center)
  mesh.position.y -= box.min.y
}

function getMaterial() {
  const presets = {
    plastic: { color: 0xf4f4f4, roughness: 0.78, metalness: 0.02 },
    resin: { color: 0xdbe7f2, roughness: 0.16, metalness: 0.02, transmission: 0.34, thickness: 1.2 },
    metal: { color: 0xb9c0c9, roughness: 0.25, metalness: 0.9 },
    ceramic: { color: 0xf0ebde, roughness: 0.84, metalness: 0.03 },
    custom: {
      color: new THREE.Color(state.customColor),
      roughness: state.roughness,
      metalness: state.metalness
    }
  }

  const config = presets[state.material] || presets.plastic
  return state.material === 'resin' ? new THREE.MeshPhysicalMaterial(config) : new THREE.MeshStandardMaterial(config)
}

function applyRenderMode(material) {
  material.wireframe = state.renderMode === 'wireframe'
  material.flatShading = false
  material.needsUpdate = true

  if (state.renderMode === 'normals') {
    material.dispose()
    return new THREE.MeshNormalMaterial({ wireframe: false })
  }

  if (state.sectionCut || state.renderMode === 'section') {
    material.clippingPlanes = [sectionPlane]
  } else {
    material.clippingPlanes = []
  }
  return material
}

function switchAlgorithm(next, skipReset = false) {
  state.algorithm = next
  if (!skipReset) resetSimulation()
}

function resetSimulation() {
  if (state.algorithm === 'reactionDiffusion') {
    rd.reset(state.initialCondition)
    if (state.preset && ReactionDiffusion.presets()[state.preset]) {
      const p = ReactionDiffusion.presets()[state.preset]
      state.feed = p.feed
      state.kill = p.kill
    }
  } else {
    dg.reset(state.dgInitialShape)
  }

  state.frameCount = 0
  lastMeshFrame = 0
  perf.warning = ''
  scheduleMeshRegen()
}

function applyPreset(name) {
  if (ReactionDiffusion.presets()[name]) {
    const p = ReactionDiffusion.presets()[name]
    state.feed = p.feed
    state.kill = p.kill
    state.preset = name
  }
}

function stepSimulation() {
  const current = state.isPlaying
  state.isPlaying = false
  updateSimulation()
  scheduleMeshRegen()
  state.isPlaying = current
}

function setLighting(mode) {
  state.lighting = mode
  if (mode === 'warm') {
    ambient.color.set(0xfff0d8)
    ambient.intensity = 0.42
    keyLight.color.set(0xffd49b)
    fillLight.color.set(0xffb476)
    rimLight.color.set(0xffefba)
  } else if (mode === 'cool') {
    ambient.color.set(0xd7ebff)
    ambient.intensity = 0.46
    keyLight.color.set(0x8ac3ff)
    fillLight.color.set(0x7ca2ff)
    rimLight.color.set(0xc3e0ff)
  } else if (mode === 'dramatic') {
    ambient.color.set(0xffffff)
    ambient.intensity = 0.2
    keyLight.color.set(0xffffff)
    fillLight.color.set(0x7f8fa2)
    rimLight.color.set(0xffcf96)
  } else {
    ambient.color.set(0xffffff)
    ambient.intensity = 0.45
    keyLight.color.set(0xffffff)
    fillLight.color.set(0x99b9ff)
    rimLight.color.set(0xffdda8)
  }
  scheduleMeshRegen()
}

function updateFps(now) {
  perf.frames++
  if (now - perf.lastFpsSample > 500) {
    perf.fps = (perf.frames * 1000) / (now - perf.lastFpsSample)
    perf.frames = 0
    perf.lastFpsSample = now

    if (perf.fps < 20) {
      state.iterationsPerFrame = Math.max(1, state.iterationsPerFrame - 1)
      state.update3DEveryNFrames = Math.min(20, state.update3DEveryNFrames + 1)
      state.resolution = 'low'
      perf.warning = 'Adaptive quality enabled (low FPS)'
    }
  }
}

function updateOverlays() {
  overlay2D.textContent = `Algorithm: ${state.algorithm}\nFPS: ${perf.fps.toFixed(1)}\nFrame: ${state.frameCount}\nIter/frame: ${state.iterationsPerFrame}\n3D interval: ${state.update3DEveryNFrames}`

  overlay3D.textContent = `Mode: ${state.conversionMode}\nMesh gen: ${perf.meshMs.toFixed(1)} ms\nTriangles: ${Math.round(meshPolyCount)}\nDecimation: ${state.meshDecimation}${
    perf.warning ? `\nWarning: ${perf.warning}` : ''
  }`

  brushIndicator.textContent = state.brushEnabled ? 'Brush On' : 'Brush Off'
  brushIndicator.style.borderColor = state.brushEnabled ? 'var(--accent)' : '#33424d'
}

function setupGui() {
  const gui = new GUI({ title: 'Controls' })

  const algorithmFolder = gui.addFolder('Algorithm')
  algorithmFolder
    .add(state, 'scenePreset', Object.keys(builtInPresets))
    .name('Built-in')
    .onChange((v) => {
      Object.assign(state, builtInPresets[v])
      resetSimulation()
      scheduleMeshRegen()
    })
  algorithmFolder.add(state, 'algorithm', ['reactionDiffusion', 'differentialGrowth']).name('Type').onChange((v) => switchAlgorithm(v))
  algorithmFolder.add(state, 'preset', Object.keys(ReactionDiffusion.presets())).name('RD Preset').onChange((v) => {
    applyPreset(v)
    resetSimulation()
  })
  algorithmFolder.add(state, 'initialCondition', ['center', 'random', 'grid']).name('RD Seed').onChange(resetSimulation)
  algorithmFolder.add(state, 'dgInitialShape', ['circle', 'line', 'spiral', 'polygon']).name('DG Seed').onChange(resetSimulation)
  algorithmFolder.add(state, 'growthBehavior', ['uniform', 'attractor', 'noise', 'edge']).name('DG Behavior')

  const rdFolder = algorithmFolder.addFolder('Reaction-Diffusion')
  rdFolder.add(state, 'feed', 0.01, 0.1, 0.001)
  rdFolder.add(state, 'kill', 0.04, 0.08, 0.001)
  rdFolder.add(state, 'diffusionA', 0.5, 2, 0.01)
  rdFolder.add(state, 'diffusionB', 0.1, 1, 0.01)
  rdFolder.add(state, 'deltaTime', 0.5, 2, 0.01)

  const dgFolder = algorithmFolder.addFolder('Differential Growth')
  dgFolder.add(state, 'growthRate', 0.001, 0.05, 0.001)
  dgFolder.add(state, 'minEdgeLength', 2, 10, 0.25)
  dgFolder.add(state, 'maxEdgeLength', 5, 20, 0.5)
  dgFolder.add(state, 'repulsionRadius', 5, 30, 1)
  dgFolder.add(state, 'repulsionStrength', 0.01, 0.5, 0.01)
  dgFolder.add(state, 'centerAttraction', 0, 0.1, 0.001)

  const conversionFolder = gui.addFolder('3D Conversion')
  conversionFolder.add(state, 'conversionMode', ['heightMap', 'contour', 'volumetric', 'voronoi']).name('Mode').onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'heightScale', 0.5, 50, 0.1).name('Height').onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'baseThickness', 0, 10, 0.1).name('Base').onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'invert').onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'smoothing', 0, 10, 1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'resolution', ['low', 'medium', 'high']).onChange(scheduleMeshRegen)

  conversionFolder.add(state, 'contourLevels', 3, 20, 1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'layerHeight', 0.5, 5, 0.1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'wallThickness', 0.5, 3, 0.1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'topCap').onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'bottomCap').onChange(scheduleMeshRegen)

  conversionFolder.add(state, 'baseShape', ['sphere', 'cylinder', 'cube']).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'inflationStrength', 0.1, 5, 0.1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'segments', 8, 64, 1).onChange(scheduleMeshRegen)

  conversionFolder.add(state, 'seedDensity', 10, 500, 1).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'structureType', ['solid', 'frame']).onChange(scheduleMeshRegen)
  conversionFolder.add(state, 'extrudeHeight', 2, 20, 0.1).onChange(scheduleMeshRegen)

  const visualFolder = gui.addFolder('Visualization')
  visualFolder.add(state, 'colorScheme', ['grayscale', 'heatmap', 'debug'])
  visualFolder.add(state, 'showGrid')
  visualFolder.add(state, 'material', ['plastic', 'resin', 'metal', 'ceramic', 'custom']).onChange(scheduleMeshRegen)
  visualFolder.addColor(state, 'customColor').onChange(scheduleMeshRegen)
  visualFolder.add(state, 'roughness', 0, 1, 0.01).onChange(scheduleMeshRegen)
  visualFolder.add(state, 'metalness', 0, 1, 0.01).onChange(scheduleMeshRegen)
  visualFolder.add(state, 'lighting', ['studio', 'warm', 'cool', 'dramatic']).onChange((v) => setLighting(v))
  visualFolder.add(state, 'renderMode', ['shaded', 'wireframe', 'normals', 'section']).onChange(scheduleMeshRegen)
  visualFolder.add(state, 'sectionCut').onChange(scheduleMeshRegen)
  visualFolder.add(state, 'autoRotate')

  const playback = gui.addFolder('Playback')
  playback.add(state, 'isPlaying').name('Play')
  playback.add(state, 'iterationsPerFrame', 1, 50, 1).name('Speed')
  playback.add(state, 'update3DEveryNFrames', 1, 20, 1).name('3D cadence')
  playback.add({ step: stepSimulation }, 'step')
  playback.add({ reset: resetSimulation }, 'reset')

  const exportFolder = gui.addFolder('Export')
  exportFolder.add(state, 'targetExportSize', 10, 200, 1).name('Scale (mm)')
  exportFolder.add(state, 'units', ['mm', 'cm', 'in'])
  exportFolder.add(state, 'meshDecimation', ['none', 'low', 'medium', 'high']).onChange(scheduleMeshRegen)
  exportFolder.add(state, 'manifoldCheck')
  exportFolder.add({ obj: onExportObj }, 'obj').name('Export OBJ')
  exportFolder.add({ stl: onExportStl }, 'stl').name('Export STL')
  exportFolder.add({ gltf: onExportGltf }, 'gltf').name('Export GLTF')

  const advanced = gui.addFolder('Advanced')
  advanced.add(state, 'brushEnabled')
  advanced.add(state, 'brushSize', 2, 40, 1)
  advanced.add(state, 'brushIntensity', 0.1, 3, 0.1)
  advanced.add(state, 'brushMode', ['add', 'erase'])
  advanced.add({ save: saveStateFile }, 'save').name('Save JSON')
  advanced.add({ load: () => presetInput.click() }, 'load').name('Load JSON')
  advanced.add({ share: copyShareUrl }, 'share').name('Copy URL')

  gui.close()
}

function setupUiActions() {
  document.getElementById('play-pause').addEventListener('click', () => {
    state.isPlaying = !state.isPlaying
    document.getElementById('play-pause').textContent = state.isPlaying ? 'Pause' : 'Play'
  })
  document.getElementById('step').addEventListener('click', stepSimulation)
  document.getElementById('reset').addEventListener('click', resetSimulation)
  document.getElementById('toggle-brush').addEventListener('click', () => {
    state.brushEnabled = !state.brushEnabled
  })

  document.getElementById('export-png').addEventListener('click', onExportPng)
  document.getElementById('export-obj').addEventListener('click', onExportObj)
  document.getElementById('export-stl').addEventListener('click', onExportStl)
  document.getElementById('export-gltf').addEventListener('click', onExportGltf)
  document.getElementById('save-preset').addEventListener('click', saveStateFile)
  document.getElementById('load-preset').addEventListener('click', () => presetInput.click())
  document.getElementById('share-url').addEventListener('click', copyShareUrl)

  document.getElementById('fit-view').addEventListener('click', fitToView)
  document.getElementById('reset-camera').addEventListener('click', resetCamera)
  document.getElementById('toggle-projection').addEventListener('click', toggleProjection)

  presetInput.addEventListener('change', (ev) => {
    const file = ev.target.files?.[0]
    if (!file) return
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text)
        Object.assign(state, parsed)
        resetSimulation()
        scheduleMeshRegen()
        showToast('Preset loaded')
      } catch {
        showToast('Invalid preset file', true)
      }
    })
  })

  window.addEventListener('resize', updateLayout)

  for (const tab of document.querySelectorAll('.mobile-tab')) {
    tab.addEventListener('click', () => {
      const target = tab.dataset.tab
      for (const b of document.querySelectorAll('.mobile-tab')) b.classList.toggle('active', b === tab)
      for (const pane of document.querySelectorAll('.pane')) {
        pane.classList.toggle('active', pane.dataset.pane === target)
      }
    })
  }

  canvas2D.addEventListener('pointerdown', (ev) => {
    brushDown = true
    applyBrush(ev)
  })
  canvas2D.addEventListener('pointermove', (ev) => {
    if (brushDown) applyBrush(ev)
  })
  window.addEventListener('pointerup', () => {
    brushDown = false
  })

  window.addEventListener('keydown', (ev) => {
    if (ev.target?.tagName === 'INPUT') return
    const key = ev.key.toLowerCase()
    if (key === ' ') {
      ev.preventDefault()
      state.isPlaying = !state.isPlaying
    }
    if (key === 'r') resetSimulation()
    if (key === 's') stepSimulation()
    if (key === 'e') onExportObj()
    if (key === 'b') state.brushEnabled = !state.brushEnabled
    if (key === 'g') state.showGrid = !state.showGrid
    if (key >= '1' && key <= '4') {
      const modes = ['heightMap', 'contour', 'volumetric', 'voronoi']
      state.conversionMode = modes[Number(key) - 1]
      scheduleMeshRegen()
    }
  })
}

function applyBrush(event) {
  if (!state.brushEnabled) return
  const rect = canvas2D.getBoundingClientRect()
  const x = ((event.clientX - rect.left) / rect.width) * canvas2D.width
  const y = ((event.clientY - rect.top) / rect.height) * canvas2D.height
  const erase = state.brushMode === 'erase'

  if (state.algorithm === 'reactionDiffusion') {
    rd.seedAt(x, y, state.brushSize, state.brushIntensity, erase)
  } else {
    dg.seedAt(x, y, state.brushSize, state.brushIntensity, erase)
  }

  scheduleMeshRegen()
}

function updateLayout() {
  const pane = document.querySelector('.pane-preview.active') || document.querySelector('.pane-preview')
  const rect = pane.getBoundingClientRect()
  const w = Math.max(1, rect.width)
  const h = Math.max(1, rect.height - 32)
  renderer.setSize(w, h, false)

  if (projectionType === 'perspective') {
    camera.aspect = w / h
  } else {
    const frustum = 18
    camera.left = (-frustum * w) / h
    camera.right = (frustum * w) / h
    camera.top = frustum
    camera.bottom = -frustum
  }
  camera.updateProjectionMatrix()
}

function fitToView() {
  if (!mesh3D) return
  const box = new THREE.Box3().setFromObject(mesh3D)
  const size = box.getSize(new THREE.Vector3()).length()
  const center = box.getCenter(new THREE.Vector3())
  controls.target.copy(center)
  camera.position.copy(center).add(new THREE.Vector3(size * 0.6, size * 0.55, size * 0.6))
  controls.update()
}

function resetCamera() {
  controls.target.set(0, 0, 0)
  camera.position.set(24, 18, 24)
  camera.lookAt(0, 0, 0)
}

function toggleProjection() {
  const pos = camera.position.clone()
  const target = controls.target.clone()

  if (projectionType === 'perspective') {
    const ortho = new THREE.OrthographicCamera(-18, 18, 18, -18, 0.1, 1000)
    ortho.position.copy(pos)
    ortho.lookAt(target)
    camera = ortho
    projectionType = 'orthographic'
    document.getElementById('toggle-projection').textContent = 'Orthographic'
  } else {
    const persp = createPerspectiveCamera()
    persp.position.copy(pos)
    persp.lookAt(target)
    camera = persp
    projectionType = 'perspective'
    document.getElementById('toggle-projection').textContent = 'Perspective'
  }

  controls.object = camera
  updateLayout()
}

function createPerspectiveCamera() {
  const cam = new THREE.PerspectiveCamera(50, 1, 0.1, 1000)
  cam.position.set(24, 18, 24)
  cam.lookAt(0, 0, 0)
  return cam
}

function getScaledClone() {
  if (!mesh3D) return null
  const clone = mesh3D.clone()
  clone.geometry = mesh3D.geometry.clone()

  const box = new THREE.Box3().setFromBufferAttribute(clone.geometry.getAttribute('position'))
  const size = box.getSize(new THREE.Vector3())
  const maxDim = Math.max(size.x, size.y, size.z) || 1

  let target = state.targetExportSize
  if (state.units === 'cm') target *= 10
  if (state.units === 'in') target *= 25.4

  const scale = target / maxDim
  clone.scale.setScalar(scale)
  return clone
}

function onExportObj() {
  const clone = getScaledClone()
  if (!clone) return
  const text = exportMeshToOBJ(clone)
  downloadBlob(new Blob([text], { type: 'text/plain' }), exportName('obj'))
  showToast('OBJ exported')
}

function onExportStl() {
  const clone = getScaledClone()
  if (!clone) return
  const stl = exportMeshToSTL(clone, true)
  downloadBlob(new Blob([stl], { type: 'application/octet-stream' }), exportName('stl'))
  showToast('STL exported')
}

async function onExportGltf() {
  const clone = getScaledClone()
  if (!clone) return
  const out = await exportMeshToGLTF(clone)
  downloadBlob(new Blob([out.data], { type: out.mime }), exportName(out.ext))
  showToast('GLTF exported')
}

function onExportPng() {
  canvas2D.toBlob((blob) => {
    if (!blob) return
    downloadBlob(blob, `emergentform_pattern_${Date.now()}.png`)
    showToast('Screenshot saved')
  }, 'image/png')
}

function saveStateFile() {
  const payload = JSON.stringify(state, null, 2)
  downloadBlob(new Blob([payload], { type: 'application/json' }), `emergentform_preset_${Date.now()}.json`)
  showToast('Preset saved')
}

function copyShareUrl() {
  const encoded = encodeURIComponent(btoa(JSON.stringify(state)))
  const url = `${location.origin}${location.pathname}#state=${encoded}`
  navigator.clipboard.writeText(url)
  showToast('Share URL copied')
}

function applyHashState() {
  const hash = location.hash
  const match = hash.match(/state=([^&]+)/)
  if (!match) return
  try {
    const decoded = JSON.parse(atob(decodeURIComponent(match[1])))
    Object.assign(state, decoded)
    showToast('Loaded state from URL')
  } catch {
    showToast('Could not parse URL state', true)
  }
}

function exportName(ext) {
  return `emergentform_${state.algorithm}_${state.conversionMode}_${Date.now()}.${ext}`
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

let toastTimer = 0
function showToast(text, isWarning = false) {
  toastEl.textContent = text
  toastEl.style.borderColor = isWarning ? 'var(--warn)' : '#354a5b'
  toastEl.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200)
}

window.addEventListener('beforeunload', () => {
  renderer.dispose()
  if (mesh3D) {
    mesh3D.geometry.dispose()
    mesh3D.material.dispose()
  }
})

// Expose quick preset application in console for debugging.
window.emergentform = {
  state,
  applyBuiltInPreset(name) {
    if (!builtInPresets[name]) return
    Object.assign(state, builtInPresets[name])
    resetSimulation()
    scheduleMeshRegen()
  }
}
