// A small WebGL2 renderer for the harbour: boxes with one sun, its shadow, and lettering on the front faces.
const FLOATS = 17 // at, x axis, y axis, z axis, colour, material, lettering
const SHADOW = 2048
const COLS = 2, ROWS = 8
export const PLAIN = 0, RIBBED = 1, WATER = 2, FLAT = 3

const IN = `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 at;
layout(location=3) in vec3 ax; layout(location=4) in vec3 ay; layout(location=5) in vec3 az; layout(location=6) in vec3 tint; layout(location=7) in vec2 kind;`
const VERT = `#version 300 es
${IN}
uniform mat4 vp, sun; out vec3 w, nn, nl, col, q, s; out vec4 sh; flat out vec2 k;
void main(){ w = at+ax*p.x+ay*p.y+az*p.z; vec3 d = vec3(dot(ax,ax),dot(ay,ay),dot(az,az));
  nn = normalize(ax*n.x/d.x+ay*n.y/d.y+az*n.z/d.z); nl = n; col = tint; q = p; s = sqrt(d); k = kind;
  sh = sun*vec4(w+nn*.07,1.); gl_Position = vp*vec4(w,1.); }`
const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 w, nn, nl, col, q, s; in vec4 sh; flat in vec2 k; out vec4 o;
uniform vec3 light, bg; uniform sampler2DShadow depth; uniform sampler2D sign_;
vec4 letters(float tile, vec2 uv){ vec2 c = vec2(mod(tile,${COLS}.), floor(tile/${COLS}.)); return texture(sign_, (c+vec2(uv.x,1.-uv.y))/vec2(${COLS}.,${ROWS}.)); }
void main(){
  vec3 m = sh.xyz*.5+.5; float lit = 0.;
  for(int i=0;i<4;i++) lit += texture(depth, vec3(m.xy+vec2(float(i&1)-.5,float(i>>1)-.5)/${SHADOW}., m.z-.0008))*.25;
  if(any(greaterThan(abs(m-.5),vec3(.5)))) lit = 1.;
  int kind = int(k.x+.5); vec3 c = col;
  if(kind==${WATER}) c = bg*mix(.8,1.,lit);
  else if(kind!=${FLAT}) {
    vec3 wall = col;
    if(kind==${RIBBED} && abs(nl.y)<.5) {
      float u = abs(nl.z)>.5 ? q.x*s.x : q.z*s.z, half_ = (abs(nl.z)>.5 ? s.x : s.z)*.5, v = q.y*s.y;
      float inside = step(abs(u),half_-.16)*step(.16,v)*step(v,s.y-.16), f = fwidth(u);
      wall *= 1.+inside*.1*sin(u*15.)*(1.-smoothstep(.1,.26,f)) - (1.-inside)*.07;
    }
    if(k.y>=0. && nl.z>.5) { vec2 uv = vec2(q.x+.5,q.y); float t = floor(k.y), f = k.y-t;
      vec2 dx = dFdx(uv), dy = dFdy(uv); vec4 a = letters(t,uv), b = letters(min(t+1.,15.),uv);
      vec4 l = f<=0. ? a : mix(a,b,step(uv.x,f)); wall = wall*(1.-l.a)+l.rgb; if(f>0.) wall += .5*smoothstep(.012,0.,abs(uv.x-f)); }
    float d = max(dot(nn,light),0.)*lit;
    c = wall*(.5+.12*(nn.y*.5+.5)+.2*max(nn.z,0.)+.48*d);
  }
  c += (fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  o = vec4(c,1.); }`
const DEPTH_VERT = `#version 300 es
${IN}
uniform mat4 sun; void main(){ gl_Position = sun*vec4(at+ax*p.x+ay*p.y+az*p.z + 0.*(n+tint+kind.xxy),1.); }`
const DEPTH_FRAG = `#version 300 es
precision mediump float; void main(){}`

function cube() {
  const v = [], face = (n, a, b, c, d) => [a, b, c, a, c, d].forEach((p) => v.push(...p, ...n)), l = -0.5, r = 0.5
  face([0, 1, 0], [l, 1, r], [r, 1, r], [r, 1, l], [l, 1, l])
  face([0, -1, 0], [l, 0, l], [r, 0, l], [r, 0, r], [l, 0, r])
  face([0, 0, 1], [l, 0, r], [r, 0, r], [r, 1, r], [l, 1, r])
  face([0, 0, -1], [r, 0, l], [l, 0, l], [l, 1, l], [r, 1, l])
  face([1, 0, 0], [r, 0, r], [r, 0, l], [r, 1, l], [r, 1, r])
  face([-1, 0, 0], [l, 0, l], [l, 0, r], [l, 1, r], [l, 1, l])
  return new Float32Array(v)
}

const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Projection times view for an eye circling a target; shift moves the picture in clip space. */
export function camera({ target, yaw, pitch, dist, shift }, aspect, fov) {
  const eye = [target[0] + dist * Math.cos(pitch) * Math.sin(yaw), target[1] + dist * Math.sin(pitch), target[2] + dist * Math.cos(pitch) * Math.cos(yaw)]
  const z = norm(eye.map((e, i) => e - target[i])), x = norm(cross([0, 1, 0], z)), y = cross(z, x)
  const f = 1 / Math.tan(fov / 2), near = 2, far = 400
  const row = (a, k) => [a[0] * k, a[1] * k, a[2] * k, -dot(a, eye) * k]
  const rx = row(x, f / aspect), ry = row(y, f), rz = row(z, 1), A = (far + near) / (near - far), B = (2 * far * near) / (near - far)
  return new Float32Array([0, 1, 2, 3].flatMap((i) => [rx[i] - shift[0] * rz[i], ry[i] - shift[1] * rz[i], rz[i] * A + (i === 3 ? B : 0), -rz[i]]))
}
export const project = (m, [x, y, z]) => {
  const k = m[3] * x + m[7] * y + m[11] * z + m[15]
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / k, (m[1] * x + m[5] * y + m[9] * z + m[13]) / k]
}
/** A flat view from the sun that covers `half` units around the target. */
function sunView(dir, target, half) {
  const z = norm(dir), x = norm(cross([0, 1, 0], z)), y = cross(z, x)
  return new Float32Array([0, 1, 2, 3].flatMap((i) => i < 3 ? [x[i] / half, y[i] / half, -z[i] / half, 0] : [-dot(x, target) / half, -dot(y, target) / half, dot(z, target) / half, 1]))
}

function link(gl, vert, frag) {
  const program = gl.createProgram()
  for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
    const s = gl.createShader(type)
    gl.shaderSource(s, src); gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s))
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  return [program, (name) => gl.getUniformLocation(program, name)]
}

/** Returns null without WebGL2. `most` is the largest number of boxes in one picture. */
export function renderer(canvas, { most, bg, sun, middle, reach }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' })
  if (!gl) return null
  const [scene, u] = link(gl, VERT, FRAG), [depth, du] = link(gl, DEPTH_VERT, DEPTH_FRAG)
  const data = new Float32Array(most * FLOATS)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW)
  for (const i of [0, 1]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12) }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  for (const [i, size, off] of [[2, 3, 0], [3, 3, 3], [4, 3, 6], [5, 3, 9], [6, 3, 12], [7, 2, 15]]) {
    gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, off * 4); gl.vertexAttribDivisor(i, 1)
  }
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE)

  const map = gl.createTexture(), target = gl.createFramebuffer()
  gl.bindTexture(gl.TEXTURE_2D, map)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW)
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const light = norm(sun), view = sunView(sun, middle, reach), signs = gl.createTexture()
  gl.useProgram(depth); gl.uniformMatrix4fv(du('sun'), false, view)
  gl.useProgram(scene); gl.uniformMatrix4fv(u('sun'), false, view)
  gl.uniform3fv(u('light'), light); gl.uniform3fv(u('bg'), bg); gl.uniform1i(u('depth'), 0); gl.uniform1i(u('sign_'), 1)
  const vp = u('vp'), sharp = gl.getExtension('EXT_texture_filter_anisotropic')
  let n = 0
  const put = (at, x, y, z, color, kind, tile) => { data.set([...at, ...x, ...y, ...z, ...color, kind, tile], n++ * FLOATS) }

  return {
    clear() { n = 0 },
    /** A box standing at x y z, turned around the z axis by `roll` and the y axis by `turn`. */
    box(x, y, z, w, h, d, color, { kind = PLAIN, tile = -1, roll = 0, turn = 0 } = {}) {
      const c = Math.cos(roll), s = Math.sin(roll), ct = Math.cos(turn), st = Math.sin(turn)
      put([x, y, z], [w * c * ct, w * s, -w * c * st], [-h * s * ct, h * c, h * s * st], [d * st, 0, d * ct], color, kind, tile)
    },
    /** A straight bar between two points. */
    bar(a, b, thick, color) {
      const y = b.map((v, i) => v - a[i]), z = norm(cross(Math.abs(norm(y)[2]) > 0.9 ? [1, 0, 0] : norm(cross([0, 0, 1], y)), y)), x = norm(cross(y, z))
      put(a, x.map((v) => v * thick), y, z.map((v) => v * thick), color, PLAIN, -1)
    },
    /** Lettering: a canvas with 2 by 8 tiles. */
    letter(picture) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, signs)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture)
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4)
    },
    draw(matrix) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * FLOATS)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.viewport(0, 0, SHADOW, SHADOW)
      gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(depth); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(...bg, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.bindTexture(gl.TEXTURE_2D, map)
      gl.useProgram(scene); gl.uniformMatrix4fv(vp, false, matrix); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, n)
    },
  }
}
