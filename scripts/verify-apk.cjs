const fs = require('node:fs')
const { unzipSync } = require('fflate')
const assert = require('node:assert/strict')
const path = process.argv[2] || 'android/app/build/outputs/apk/release/app-release.apk'
const files = unzipSync(fs.readFileSync(path), {
  filter: ({ name }) =>
    /\.glb$|^assets\/index\.android\.bundle$|^lib\/arm64-v8a\/libexpo-gl\.so$/.test(name),
})
assert(files['assets/index.android.bundle']?.length, 'Missing JS bundle')
assert(files['lib/arm64-v8a/libexpo-gl.so']?.length, 'Missing arm64 Expo GL')
const model = Object.keys(files).find((f) => f.endsWith('.glb'))
assert(model && fs.readFileSync('assets/dora.glb').equals(files[model]), 'Embedded model mismatch')
const map = fs.readFileSync('android/app/build/outputs/mapping/release/mapping.txt', 'utf8')
function classBody(name) {
  const index = map.indexOf('expo.modules.gl.' + name + ' -> ')
  assert(index >= 0, 'R8 mapping missing ' + name)
  return map.slice(index).split(/\n(?=[^ #\r])/)[0]
}
assert.match(
  classBody('GLView'),
  /<init>\(android.content.Context,expo.modules.kotlin.AppContext\).* -> <init>/,
)
assert.match(classBody('GLContext'), /void flush\(\).* -> flush\r?$/m)
const sources = JSON.parse(
  fs.readFileSync(
    'android/app/build/generated/sourcemaps/react/release/index.android.bundle.map',
    'utf8',
  ),
).sources
assert.equal(sources.filter((x) => x.includes('three/build/three')).length, 1)
console.log('Verified Android JS, Three.js, offline GLB, GLView and JNI flush')
