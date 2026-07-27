import * as THREE from "three";
import { particleFragmentShader, particleVertexShader } from "./shaders/particleShaders";

export type ColorTheme = "ice" | "plasma" | "solar";

const PALETTES: Record<ColorTheme, [number, number, number][]> = {
  ice: [[0x52d6ff, 0x9fe9ff, 0xf4fdff]],
  plasma: [[0x6848ff, 0xd17cff, 0xffd7fb]],
  solar: [[0xa9c98a, 0xffd78f, 0xffffef]],
};

export function createParticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uState: { value: null },
      uSeedLife: { value: null },
      uPointSize: { value: 1.65 },
      uPixelRatio: { value: 1 },
      uRms: { value: 0.2 },
      uHigh: { value: 0.1 },
      uVisualTime: { value: 0 },
      uExposure: { value: 1.0 },
      uColorA: { value: new THREE.Color() },
      uColorB: { value: new THREE.Color() },
      uColorC: { value: new THREE.Color() },
    },
    vertexShader: particleVertexShader,
    fragmentShader: particleFragmentShader,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
}

export function applyTheme(material: THREE.ShaderMaterial, theme: ColorTheme): void {
  const [a, b, c] = PALETTES[theme][0];
  material.uniforms.uColorA.value.setHex(a).convertSRGBToLinear();
  material.uniforms.uColorB.value.setHex(b).convertSRGBToLinear();
  material.uniforms.uColorC.value.setHex(c).convertSRGBToLinear();
}

