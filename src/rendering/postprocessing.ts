import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { AfterimagePass } from "three/examples/jsm/postprocessing/AfterimagePass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";

const vignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uStrength: { value: 0.68 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uStrength;
    varying vec2 vUv;
    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      vec2 p = vUv - 0.5;
      float vignette = 1.0 - smoothstep(0.20, 0.74, dot(p, p)) * uStrength;
      gl_FragColor = vec4(color.rgb * vignette, color.a);
    }
  `,
};

export interface PostProcessingPipeline {
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  afterimage: AfterimagePass;
  dispose: () => void;
}

export function createPostProcessing(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): PostProcessingPipeline {
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  const afterimage = new AfterimagePass(0.875);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.92, 0.72, 0.15);
  const vignette = new ShaderPass(vignetteShader);
  composer.addPass(renderPass);
  composer.addPass(afterimage);
  composer.addPass(bloom);
  composer.addPass(vignette);
  return {
    composer,
    bloom,
    afterimage,
    dispose: () => {
      composer.dispose();
      renderPass.dispose();
      afterimage.dispose();
      bloom.dispose();
      vignette.dispose();
    },
  };
}

