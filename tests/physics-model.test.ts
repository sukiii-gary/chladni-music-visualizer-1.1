import assert from "node:assert/strict";
import test from "node:test";
import {
  CIRCULAR_PLATE_MODES,
  evaluateCircularPlateMode,
  MODE_COUNT,
  PLATE_MODEL,
  radialModeDerivative,
  radialModeValue,
} from "../src/physics/circularPlateModes";

test("all modal bases satisfy clamped edge displacement and slope conditions", () => {
  CIRCULAR_PLATE_MODES.forEach((mode, index) => {
    assert.ok(
      Math.abs(radialModeValue(index, 1)) < 2e-7,
      `${mode.id} violates w(a)=0`,
    );
    assert.ok(
      Math.abs(radialModeDerivative(index, 1)) < 2e-6,
      `${mode.id} violates dw/dr(a)=0`,
    );
  });
});

test("radial order matches the number of interior nodal circles", () => {
  CIRCULAR_PLATE_MODES.forEach((mode, modeIndex) => {
    let crossings = 0;
    let previous = radialModeValue(modeIndex, 0.001);
    for (let sample = 2; sample < 4998; sample += 1) {
      const current = radialModeValue(modeIndex, sample / 5000);
      if (previous * current < 0) crossings += 1;
      previous = current;
    }
    assert.equal(crossings, mode.nodalCircles, `${mode.id} radial node count`);
  });
});

test("a coherent point-excitation axis preserves mirror symmetry", () => {
  const amplitudes = Float32Array.from(
    { length: MODE_COUNT },
    (_, index) => Math.sin(index * 1.37) * CIRCULAR_PLATE_MODES[index].excitationGain,
  );
  const field = (radius: number, theta: number) => {
    let value = 0;
    for (let index = 0; index < MODE_COUNT; index += 1) {
      value += amplitudes[index] * evaluateCircularPlateMode(index, radius, theta);
    }
    return value;
  };

  for (const radius of [0.13, 0.37, 0.62, 0.88]) {
    for (const theta of [0.21, 0.73, 1.29, 2.42]) {
      assert.ok(Math.abs(field(radius, theta) - field(radius, -theta)) < 1e-10);
    }
  }
});

test("the off-centre exciter can couple non-axisymmetric modes", () => {
  CIRCULAR_PLATE_MODES.forEach((mode, index) => {
    if (mode.angularOrder > 0) {
      assert.ok(Math.abs(radialModeValue(index, 0)) < 1e-10, `${mode.id} should vanish at centre`);
    }
    assert.ok(
      Math.abs(mode.excitationGain - radialModeValue(index, PLATE_MODEL.excitationRadius)) < 1e-12,
      `${mode.id} participation factor`,
    );
  });
});

test("relative frequency follows lambda squared and the reference mode is 440 Hz", () => {
  const first = CIRCULAR_PLATE_MODES[0];
  CIRCULAR_PLATE_MODES.forEach((mode) => {
    const expectedRatio = mode.eigenvalue ** 2 / first.eigenvalue ** 2;
    assert.ok(Math.abs(mode.frequencyRatio - expectedRatio) < 1e-12);
  });
  const reference = CIRCULAR_PLATE_MODES.find(
    (mode) => mode.angularOrder === 4 && mode.radialOrder === 1,
  );
  assert.ok(reference);
  assert.ok(Math.abs(reference.naturalFrequency - 440) < 1e-9);
});
