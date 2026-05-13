import './styles.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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
import modelUrl from '../Model/Imphenzia-PixPal.glb?url';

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
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0x071014, 1);
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x081014, 0.006);
let hdriBackground = null;

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(4.4, 2.6, 5.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 1.05, 0);
controls.minDistance = 2.4;
controls.maxDistance = 9;
controls.maxPolarAngle = Math.PI * 0.5;

const baseLayer = 0;
const bloomLayer = 1;
const textureLoader = new THREE.TextureLoader();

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
paletteMaterial.customProgramCacheKey = () => 'glb-palette-attribute-base-grade-v1';

const bloomMaterial = new THREE.MeshBasicMaterial({
  map: emissionMap,
  color: 0xffffff,
  toneMapped: false
});

const modelRoot = new THREE.Group();
modelRoot.name = 'GLB palette model root';
scene.add(modelRoot);

const bloomRoot = new THREE.Group();
bloomRoot.name = 'GLB emission bloom root';
bloomRoot.layers.set(bloomLayer);
scene.add(bloomRoot);

const rim = new THREE.PointLight(0x8ee6ff, 5.5, 8);
rim.position.set(-3.6, 2.5, -2.4);
scene.add(rim);

const warmKey = new THREE.DirectionalLight(0xffdfb7, 2.5);
warmKey.position.set(4, 5, 2);
warmKey.castShadow = true;
warmKey.shadow.mapSize.set(1024, 1024);
scene.add(warmKey);

scene.add(new THREE.HemisphereLight(0xa8d9ff, 0x17200f, 1.35));
scene.add(new THREE.AmbientLight(0xffffff, 0.85));

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(5.5, 128),
  new THREE.MeshStandardMaterial({
    color: 0x141a17,
    roughness: 0.72,
    metalness: 0.08,
    envMapIntensity: 0.55
  })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.03;
floor.receiveShadow = true;
scene.add(floor);

const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
bloomComposer.setSize(window.innerWidth, window.innerHeight);
bloomComposer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
bloomComposer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.45,
  0.22,
  0.32
);
bloomComposer.addPass(bloomPass);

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
        bloomTexture: { value: bloomComposer.renderTarget2.texture }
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
      `
    }),
    'baseTexture'
  )
);
finalComposer.addPass(new OutputPass());

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();

new RGBELoader().load(
  'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr',
  (hdrTexture) => {
    hdrTexture.mapping = THREE.EquirectangularReflectionMapping;
    const envMap = pmrem.fromEquirectangular(hdrTexture).texture;
    scene.environment = envMap;
    hdriBackground = hdrTexture;
    paletteMaterial.envMapIntensity = 1.35;
    paletteMaterial.needsUpdate = true;
    syncControls();
  },
  undefined,
  () => {
    const fallback = createProceduralHdri();
    const envMap = pmrem.fromEquirectangular(fallback).texture;
    scene.environment = envMap;
    hdriBackground = fallback;
    paletteMaterial.envMapIntensity = 1.1;
    paletteMaterial.needsUpdate = true;
    syncControls();
  }
);

new GLTFLoader().load(modelUrl, ({ scene: gltfScene }) => {
  const baseModel = gltfScene;
  baseModel.traverse((object) => {
    if (!object.isMesh) return;
    object.material = paletteMaterial;
    object.castShadow = true;
    object.receiveShadow = true;
  });

  const bloomModel = baseModel.clone(true);
  bloomModel.traverse((object) => {
    if (!object.isMesh) return;
    object.material = bloomMaterial;
    object.castShadow = false;
    object.receiveShadow = false;
    object.layers.set(bloomLayer);
  });

  modelRoot.add(baseModel);
  bloomRoot.add(bloomModel);
  fitModelToScene(modelRoot, bloomRoot);
});

syncControls();
baseColorToggle?.addEventListener('change', syncControls);
skyboxModeSelect?.addEventListener('change', syncControls);
emissiveSlider?.addEventListener('input', syncControls);
bloomSlider?.addEventListener('input', syncControls);
aoSlider?.addEventListener('input', syncControls);
hueSlider?.addEventListener('input', syncControls);
temperatureSlider?.addEventListener('input', syncControls);
tintSlider?.addEventListener('input', syncControls);

function loadPaletteTexture(url, colorTexture) {
  const texture = textureLoader.load(url);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.colorSpace = colorTexture ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return texture;
}

function fitModelToScene(baseRoot, emissionRoot) {
  const box = new THREE.Box3().setFromObject(baseRoot);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxAxis = Math.max(size.x, size.y, size.z) || 1;
  const scale = 3.0 / maxAxis;
  const scaledCenter = center.clone().multiplyScalar(scale);

  for (const root of [baseRoot, emissionRoot]) {
    root.position.sub(scaledCenter);
    root.scale.setScalar(scale);
  }

  const fittedBox = new THREE.Box3().setFromObject(baseRoot);
  const yOffset = -fittedBox.min.y;
  baseRoot.position.y += yOffset;
  emissionRoot.position.y += yOffset;
  controls.target.set(0, Math.max(0.8, fittedBox.getSize(new THREE.Vector3()).y * 0.35), 0);
}

function syncControls() {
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

function animate() {
  requestAnimationFrame(animate);
  controls.update();

  const background = scene.background;
  scene.background = null;
  camera.layers.set(bloomLayer);
  bloomComposer.render();

  scene.background = background;
  camera.layers.set(baseLayer);
  finalComposer.render();
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  bloomComposer.setSize(window.innerWidth, window.innerHeight);
  finalComposer.setSize(window.innerWidth, window.innerHeight);
  ssaoPass.setSize(window.innerWidth, window.innerHeight);
});

animate();
