import './styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import baseTextureUrl from '../Textures/ImphenziaPixPal_BaseColor.png?url';
import emissionTextureUrl from '../Textures/ImphenziaPixPal_Emission.png?url';
import attributeTextureUrl from '../Textures/ImphenziaPixPal_Attributes.png?url';

const app = document.querySelector('#app');
const baseColorToggle = document.querySelector('#base-color-enabled');
const skyboxModeSelect = document.querySelector('#skybox-mode');
const emissiveSlider = document.querySelector('#emissive-intensity');
const bloomSlider = document.querySelector('#bloom-strength');
const aoSlider = document.querySelector('#ao-strength');
const hueSlider = document.querySelector('#base-hue');
const temperatureSlider = document.querySelector('#base-temperature');
const tintSlider = document.querySelector('#base-tint');
const emissiveValue = document.querySelector('#emissive-value');
const bloomValue = document.querySelector('#bloom-value');
const aoValue = document.querySelector('#ao-value');
const hueValue = document.querySelector('#hue-value');
const temperatureValue = document.querySelector('#temperature-value');
const tintValue = document.querySelector('#tint-value');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x081014, 0.008);
renderer.setClearColor(0x071014, 1);
let hdriBackground = null;

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(4.2, 2.8, 5.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.95, 0);
controls.minDistance = 3;
controls.maxDistance = 9;
controls.maxPolarAngle = Math.PI * 0.47;

const baseLayer = 0;
const bloomLayer = 1;

const manager = new THREE.LoadingManager();
const textureLoader = new THREE.TextureLoader(manager);

const baseMap = loadPaletteTexture(baseTextureUrl, true);
const emissionMap = loadPaletteTexture(emissionTextureUrl, true);
const attributeMap = loadPaletteTexture(attributeTextureUrl, false);
let paletteShader = null;

const paletteMaterial = new THREE.MeshStandardMaterial({
  map: baseMap,
  emissive: new THREE.Color(0xffffff),
  emissiveMap: emissionMap,
  emissiveIntensity: 3.5,
  roughnessMap: attributeMap,
  metalnessMap: attributeMap,
  roughness: 0.72,
  metalness: 0,
  envMapIntensity: 1.35
});
paletteMaterial.onBeforeCompile = (shader) => {
  paletteShader = shader;
  shader.uniforms.paletteHue = { value: THREE.MathUtils.degToRad(Number(hueSlider?.value ?? 0)) };
  shader.uniforms.paletteTemperature = { value: Number(temperatureSlider?.value ?? 0) };
  shader.uniforms.paletteTint = { value: Number(tintSlider?.value ?? 0) };
  shader.uniforms.paletteUseBaseColor = { value: baseColorToggle?.checked === false ? 0 : 1 };
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `
#include <common>
uniform float paletteHue;
uniform float paletteTemperature;
uniform float paletteTint;
uniform float paletteUseBaseColor;

vec3 rotatePaletteHue( vec3 color, float angle ) {
  const vec3 grayAxis = vec3( 0.57735026919 );
  float c = cos( angle );
  float s = sin( angle );
  return color * c + cross( grayAxis, color ) * s + grayAxis * dot( grayAxis, color ) * ( 1.0 - c );
}

vec3 gradePaletteBase( vec3 color ) {
  color = rotatePaletteHue( color, paletteHue );
  color.r += paletteTemperature * 0.14;
  color.b -= paletteTemperature * 0.14;
  color.g += paletteTint * 0.12;
  color.r -= paletteTint * 0.06;
  color.b -= paletteTint * 0.06;
  return max( color, vec3( 0.0 ) );
}
      `
    )
    .replace(
      '#include <map_fragment>',
      `
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  sampledDiffuseColor.rgb = gradePaletteBase( sampledDiffuseColor.rgb );
  sampledDiffuseColor.rgb = mix( vec3( 1.0 ), sampledDiffuseColor.rgb, paletteUseBaseColor );

  #ifdef DECODE_VIDEO_TEXTURE
    sampledDiffuseColor = sRGBTransferEOTF( sampledDiffuseColor );
  #endif

  diffuseColor *= sampledDiffuseColor;
#endif
      `
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `
float roughnessFactor = roughness;
#ifdef USE_ROUGHNESSMAP
  vec4 paletteAttributesForRoughness = texture2D( roughnessMap, vRoughnessMapUv );
  float roughnessReflectiveArea = paletteAttributesForRoughness.b;
  float roughnessMatteArea = paletteAttributesForRoughness.g;
  roughnessFactor = mix( 0.72, 0.08, roughnessReflectiveArea );
  roughnessFactor = mix( roughnessFactor, 0.96, roughnessMatteArea );
#endif
      `
    )
    .replace(
      '#include <metalnessmap_fragment>',
      `
float metalnessFactor = metalness;
#ifdef USE_METALNESSMAP
  vec4 paletteAttributesForMetalness = texture2D( metalnessMap, vMetalnessMapUv );
  float metalnessReflectiveArea = paletteAttributesForMetalness.b;
  metalnessFactor = metalnessReflectiveArea;
#endif
      `
    );
};
paletteMaterial.customProgramCacheKey = () => 'palette-attribute-decode-base-grade-v1';

const body = new THREE.Group();
body.name = 'Palette material demo object';
body.position.y = 1.45;
scene.add(body);

const sphereMesh = new THREE.Mesh(createSphereGeometry(), paletteMaterial);
sphereMesh.name = 'Full wrapped palette sphere';
sphereMesh.position.x = -1.45;
sphereMesh.castShadow = true;
sphereMesh.receiveShadow = true;
body.add(sphereMesh);

const cubeMesh = new THREE.Mesh(createCubeGeometry(), paletteMaterial);
cubeMesh.name = 'Full texture palette cube';
cubeMesh.position.set(1.65, 0, 0);
cubeMesh.rotation.set(0.16, -0.28, 0.06);
cubeMesh.castShadow = true;
cubeMesh.receiveShadow = true;
body.add(cubeMesh);

const bloomMaterial = new THREE.MeshBasicMaterial({
  map: emissionMap,
  color: 0xffffff,
  toneMapped: false
});

const sphereBloomMesh = new THREE.Mesh(createSphereGeometry(), bloomMaterial);
sphereBloomMesh.name = 'Sphere emissive bloom mask';
sphereBloomMesh.position.copy(sphereMesh.position);
sphereBloomMesh.scale.setScalar(1.004);
sphereBloomMesh.layers.set(bloomLayer);
body.add(sphereBloomMesh);

const cubeBloomMesh = new THREE.Mesh(createCubeGeometry(), bloomMaterial);
cubeBloomMesh.name = 'Cube emissive bloom mask';
cubeBloomMesh.position.copy(cubeMesh.position);
cubeBloomMesh.rotation.copy(cubeMesh.rotation);
cubeBloomMesh.scale.setScalar(1.004);
cubeBloomMesh.layers.set(bloomLayer);
body.add(cubeBloomMesh);

const animatedUvGeometries = [];

const samplerSpheres = [
  { name: 'Normal black-attribute sampler', swatch: [4, 5], position: [-2.55, -1.08, 1.55] },
  { name: 'Reflective blue-attribute sampler', swatch: [13, 4], position: [-0.85, -1.08, 1.55] },
  { name: 'Matte green-attribute sampler', swatch: [10, 14], position: [0.85, -1.08, 1.55] },
  { name: 'Animated UV sampler', position: [2.55, -1.08, 1.55], animateUv: true }
];

for (const sample of samplerSpheres) {
  const sampleGeometry = sample.animateUv
    ? createAnimatedUvSphereGeometry(0.36)
    : createSwatchSphereGeometry(0.36, sample.swatch);
  const sampleMesh = new THREE.Mesh(sampleGeometry, paletteMaterial);
  sampleMesh.name = sample.name;
  sampleMesh.position.set(...sample.position);
  sampleMesh.castShadow = true;
  sampleMesh.receiveShadow = true;
  body.add(sampleMesh);

  const sampleBloomGeometry = sample.animateUv
    ? createAnimatedUvSphereGeometry(0.36)
    : createSwatchSphereGeometry(0.36, sample.swatch);
  const sampleBloomMesh = new THREE.Mesh(sampleBloomGeometry, bloomMaterial);
  sampleBloomMesh.name = `${sample.name} bloom mask`;
  sampleBloomMesh.position.copy(sampleMesh.position);
  sampleBloomMesh.scale.setScalar(1.015);
  sampleBloomMesh.layers.set(bloomLayer);
  body.add(sampleBloomMesh);

  if (sample.animateUv) {
    animatedUvGeometries.push(sampleGeometry, sampleBloomGeometry);
  }
}

const stackedCubes = [
  { position: [3.45, -1.42, 0.9], rotation: [0.1, 0.4, -0.08], size: 0.44, swatch: [2, 5] },
  { position: [3.92, -1.42, 0.83], rotation: [-0.04, -0.2, 0.05], size: 0.38, swatch: [11, 13] },
  { position: [4.3, -1.42, 1.02], rotation: [0.08, 0.7, 0.02], size: 0.42, swatch: [15, 2] },
  { position: [3.63, -0.98, 0.9], rotation: [-0.12, 0.1, 0.1], size: 0.4, swatch: [13, 4] },
  { position: [4.08, -0.98, 1.0], rotation: [0.04, -0.52, -0.07], size: 0.43, swatch: [10, 14] },
  { position: [4.48, -0.98, 0.84], rotation: [0.12, 0.26, 0.04], size: 0.36, swatch: [6, 1] },
  { position: [3.86, -0.55, 0.94], rotation: [0.03, 0.82, -0.04], size: 0.39, swatch: [14, 1] },
  { position: [4.28, -0.55, 0.94], rotation: [-0.08, -0.18, 0.09], size: 0.37, swatch: [8, 10] },
  { position: [4.08, -0.15, 0.95], rotation: [0.06, 0.45, -0.1], size: 0.34, swatch: [0, 13] }
];

for (const cube of stackedCubes) {
  const stackMesh = new THREE.Mesh(createSwatchCubeGeometry(cube.size, cube.swatch), paletteMaterial);
  stackMesh.name = 'Stacked UV swatch cube';
  stackMesh.position.set(...cube.position);
  stackMesh.rotation.set(...cube.rotation);
  stackMesh.castShadow = true;
  stackMesh.receiveShadow = true;
  body.add(stackMesh);

  const stackBloomMesh = new THREE.Mesh(createSwatchCubeGeometry(cube.size, cube.swatch), bloomMaterial);
  stackBloomMesh.name = 'Stacked UV swatch cube bloom mask';
  stackBloomMesh.position.copy(stackMesh.position);
  stackBloomMesh.rotation.copy(stackMesh.rotation);
  stackBloomMesh.scale.setScalar(1.01);
  stackBloomMesh.layers.set(bloomLayer);
  body.add(stackBloomMesh);
}

const rim = new THREE.PointLight(0x8ee6ff, 6.5, 8);
rim.position.set(-3.6, 2.2, -2.4);
scene.add(rim);

const warmKey = new THREE.DirectionalLight(0xffdfb7, 2.8);
warmKey.position.set(4, 5, 2);
warmKey.castShadow = true;
warmKey.shadow.mapSize.set(1024, 1024);
scene.add(warmKey);

const fill = new THREE.HemisphereLight(0xa8d9ff, 0x17200f, 1.5);
scene.add(fill);

const ambient = new THREE.AmbientLight(0xffffff, 1.25);
scene.add(ambient);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(7.2, 128),
  new THREE.MeshStandardMaterial({
    color: 0x141a17,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.55
  })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.28;
floor.receiveShadow = true;
scene.add(floor);

const composer = new EffectComposer(renderer);
composer.renderToScreen = false;
composer.setSize(window.innerWidth, window.innerHeight);
composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.45,
  0.22,
  0.32
);
composer.addPass(bloomPass);

const finalComposer = new EffectComposer(renderer);
finalComposer.setSize(window.innerWidth, window.innerHeight);
finalComposer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
finalComposer.addPass(new RenderPass(scene, camera));
const ssaoPass = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight, 32);
ssaoPass.kernelRadius = 0.25;
ssaoPass.minDistance = 0.002;
ssaoPass.maxDistance = 0.18;
finalComposer.addPass(ssaoPass);
finalComposer.addPass(
  new ShaderPass(
    new THREE.ShaderMaterial({
      uniforms: {
        baseTexture: { value: null },
        bloomTexture: { value: composer.renderTarget2.texture }
      },
      vertexShader: `
        varying vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }
      `,
      fragmentShader: `
        uniform sampler2D baseTexture;
        uniform sampler2D bloomTexture;
        varying vec2 vUv;

        void main() {
          gl_FragColor = texture2D( baseTexture, vUv ) + vec4( texture2D( bloomTexture, vUv ).rgb, 1.0 );
        }
      `,
      defines: {}
    }),
    'baseTexture'
  )
);
finalComposer.addPass(new OutputPass());
syncGlowControls();
emissiveSlider?.addEventListener('input', syncGlowControls);
bloomSlider?.addEventListener('input', syncGlowControls);
aoSlider?.addEventListener('input', syncGlowControls);
hueSlider?.addEventListener('input', syncGlowControls);
temperatureSlider?.addEventListener('input', syncGlowControls);
tintSlider?.addEventListener('input', syncGlowControls);
baseColorToggle?.addEventListener('change', syncGlowControls);
skyboxModeSelect?.addEventListener('change', syncGlowControls);

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

new RGBELoader()
  .load(
    'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr',
    (hdrTexture) => {
      hdrTexture.mapping = THREE.EquirectangularReflectionMapping;
      const envMap = pmrem.fromEquirectangular(hdrTexture).texture;
      scene.environment = envMap;
      hdriBackground = hdrTexture;
      paletteMaterial.envMapIntensity = 1.35;
      paletteMaterial.needsUpdate = true;
      syncGlowControls();
    },
    undefined,
    () => {
      const fallback = createProceduralHdri();
      const envMap = pmrem.fromEquirectangular(fallback).texture;
      scene.environment = envMap;
      hdriBackground = fallback;
      paletteMaterial.envMapIntensity = 1.1;
      paletteMaterial.needsUpdate = true;
      syncGlowControls();
    }
  );

manager.onLoad = () => {
  document.body.classList.add('is-loaded');
};

function loadPaletteTexture(url, colorTexture) {
  const texture = textureLoader.load(url);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = true;
  texture.colorSpace = colorTexture ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

function createSphereGeometry() {
  const geometry = new THREE.SphereGeometry(1.35, 64, 32);
  geometry.rotateY(Math.PI);
  geometry.computeVertexNormals();
  return geometry;
}

function createCubeGeometry() {
  const geometry = new THREE.BoxGeometry(1.8, 1.8, 1.8, 1, 1, 1);
  geometry.computeVertexNormals();
  return geometry;
}

function createSwatchSphereGeometry(radius, swatch) {
  const geometry = new THREE.SphereGeometry(radius, 24, 16);
  placeUvInsideSwatch(geometry, swatch);
  geometry.computeVertexNormals();
  return geometry;
}

function createAnimatedUvSphereGeometry(radius) {
  const geometry = new THREE.SphereGeometry(radius, 24, 16).toNonIndexed();
  const position = geometry.attributes.position;
  geometry.userData.baseUv = new Float32Array(geometry.attributes.uv.array);
  geometry.userData.staticUv = createSwatchUvArray(geometry, [14, 1]);
  geometry.userData.animatedUvMask = new Uint8Array(position.count);

  for (let i = 0; i < position.count; i++) {
    geometry.userData.animatedUvMask[i] = position.getX(i) >= 0 ? 1 : 0;
  }

  updateAnimatedUvGeometry(geometry, 0);
  geometry.computeVertexNormals();
  return geometry;
}

function createSwatchCubeGeometry(size, swatch) {
  const geometry = new THREE.BoxGeometry(size, size, size, 1, 1, 1);
  placeUvInsideSwatch(geometry, swatch);
  geometry.computeVertexNormals();
  return geometry;
}

function placeUvInsideSwatch(geometry, swatch) {
  const swatchUv = createSwatchUvArray(geometry, swatch);
  geometry.attributes.uv.array.set(swatchUv);
  geometry.attributes.uv.needsUpdate = true;
}

function createSwatchUvArray(geometry, swatch) {
  const [column, row] = swatch;
  const grid = 16;
  const inset = 0.08;
  const minU = (column + inset) / grid;
  const maxU = (column + 1 - inset) / grid;
  const minV = (row + inset) / grid;
  const maxV = (row + 1 - inset) / grid;
  const uv = geometry.attributes.uv;
  const swatchUv = new Float32Array(uv.array.length);

  for (let i = 0; i < uv.count; i++) {
    const originalU = uv.getX(i);
    const originalV = uv.getY(i);
    const baseIndex = i * 2;
    swatchUv[baseIndex] = THREE.MathUtils.lerp(minU, maxU, originalU);
    swatchUv[baseIndex + 1] = THREE.MathUtils.lerp(minV, maxV, originalV);
  }

  return swatchUv;
}

function updateAnimatedUvGeometry(geometry, elapsed) {
  const baseUv = geometry.userData.baseUv;
  const staticUv = geometry.userData.staticUv;
  const animatedUvMask = geometry.userData.animatedUvMask;
  const uv = geometry.attributes.uv;
  const uvWindowScale = 0.22;
  const offsetU = (elapsed * 0.075) % 1;
  const offsetV = (elapsed * 0.043) % 1;

  for (let i = 0; i < uv.count; i++) {
    const baseIndex = i * 2;
    if (animatedUvMask[i]) {
      const u = (baseUv[baseIndex] * uvWindowScale + offsetU) % 1;
      const v = (baseUv[baseIndex + 1] * uvWindowScale + offsetV) % 1;
      uv.setXY(i, u, v);
    } else {
      uv.setXY(i, staticUv[baseIndex], staticUv[baseIndex + 1]);
    }
  }

  uv.needsUpdate = true;
}

function createProceduralHdri() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, '#143044');
  sky.addColorStop(0.45, '#20333f');
  sky.addColorStop(1, '#0a0e10');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const sun = ctx.createRadialGradient(760, 150, 8, 760, 150, 260);
  sun.addColorStop(0, 'rgba(255, 246, 210, 1)');
  sun.addColorStop(0.08, 'rgba(255, 222, 164, 0.75)');
  sun.addColorStop(1, 'rgba(255, 222, 164, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function syncGlowControls() {
  const emissiveIntensity = Number(emissiveSlider?.value ?? 3.5);
  const bloomStrength = Number(bloomSlider?.value ?? 0.45);
  const aoStrength = Number(aoSlider?.value ?? 0.25);
  const hue = Number(hueSlider?.value ?? 0);
  const temperature = Number(temperatureSlider?.value ?? 0);
  const tint = Number(tintSlider?.value ?? 0);
  const useBaseColor = baseColorToggle?.checked === false ? 0 : 1;

  paletteMaterial.emissiveIntensity = emissiveIntensity;
  bloomMaterial.color.setScalar(Math.max(0.2, emissiveIntensity));
  bloomPass.strength = bloomStrength;
  ssaoPass.enabled = aoStrength > 0.001;
  ssaoPass.kernelRadius = THREE.MathUtils.lerp(0.02, 0.45, aoStrength);
  ssaoPass.maxDistance = THREE.MathUtils.lerp(0.05, 0.28, aoStrength);
  syncSkyboxMode();

  if (paletteShader) {
    paletteShader.uniforms.paletteHue.value = THREE.MathUtils.degToRad(hue);
    paletteShader.uniforms.paletteTemperature.value = temperature;
    paletteShader.uniforms.paletteTint.value = tint;
    paletteShader.uniforms.paletteUseBaseColor.value = useBaseColor;
  }

  if (emissiveValue) emissiveValue.textContent = emissiveIntensity.toFixed(1);
  if (bloomValue) bloomValue.textContent = bloomStrength.toFixed(2);
  if (aoValue) aoValue.textContent = aoStrength.toFixed(2);
  if (hueValue) hueValue.textContent = Math.round(hue).toString();
  if (temperatureValue) temperatureValue.textContent = temperature.toFixed(2);
  if (tintValue) tintValue.textContent = tint.toFixed(2);
}

function syncSkyboxMode() {
  const skyboxMode = skyboxModeSelect?.value ?? 'hdri';

  if (skyboxMode === 'hdri') {
    scene.background = hdriBackground;
    renderer.setClearColor(0x071014, 1);
    return;
  }

  if (skyboxMode === 'dark') {
    scene.background = new THREE.Color(0x050608);
    renderer.setClearColor(0x050608, 1);
    return;
  }

  if (skyboxMode === 'light') {
    scene.background = new THREE.Color(0xf4f1ea);
    renderer.setClearColor(0xf4f1ea, 1);
    return;
  }

  scene.background = null;
  renderer.setClearColor(0x071014, 1);
}

function animate() {
  requestAnimationFrame(animate);
  const elapsed = performance.now() * 0.001;
  body.position.y = 1.45;
  for (const geometry of animatedUvGeometries) updateAnimatedUvGeometry(geometry, elapsed);
  controls.update();

  const background = scene.background;
  scene.background = null;
  camera.layers.set(bloomLayer);
  composer.render();

  scene.background = background;
  camera.layers.set(baseLayer);
  finalComposer.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
  finalComposer.setSize(window.innerWidth, window.innerHeight);
  ssaoPass.setSize(window.innerWidth, window.innerHeight);
});

animate();
