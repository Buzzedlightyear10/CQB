const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');

// Exercise the standalone worker with padded ONNX results, without loading a model.
for (const channels of [23, 24]) test(`segment worker decodes ${channels} channels at reader resolution`, async () => {
  const plane = 64 * 64, data = new Float32Array(channels * plane);
  data[2 * plane] = 1;
  data[14 * plane + 64] = 1;
  if (channels === 24) {
    data.fill(9, 23 * plane); // padding must not leak into the second row
    data.set([0, 0.01], 23 * plane);
    data.set([1, -1], 23 * plane + 64);
  }
  const session = { run: async () => ({ seg: { data, dims: [1, channels, 64, 64] } }) };
  const ort = { env: { wasm: {} }, Tensor: class {}, InferenceSession: { create: async () => session } };
  let seg;
  const self = { postMessage(result) { seg = result; } };
  const source = fs.readFileSync(require.resolve('../mapkit.js'), 'utf8');
  const worker = source.slice(source.indexOf('function infer()'), source.indexOf('async function segment('));
  vm.runInNewContext(worker + 'infer()', { self, ort, importScripts() {}, Uint8Array });
  await self.onmessage({ data: { model: new Blob(), rgba: new Uint8Array(16), w: 2, h: 2, width: 4, height: 2 } });
  assert.deepEqual(seg.room, Uint8Array.of(2,2,0,0,0,0,0,0));
  assert.deepEqual(seg.icon, Uint8Array.of(0,0,0,0,2,2,0,0));
  if (channels === 24) assert.deepEqual(seg.stairs, Uint8Array.of(0,0,1,1,1,1,0,0));
  else assert.equal('stairs' in seg, false);
});
