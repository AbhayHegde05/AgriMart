// Geometry measured in pixels of the 1920 × 1080 mature view. Depth is
// reconstructed, positive towards the camera. Projecting the front view onto
// each surface lets us use the last growth frame without a separate atlas.
function tomatoMesh() {
  const positions = []
  const indices = []
  function surface(cols, rows, vertex) {
    const start = positions.length / 3
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        positions.push(...vertex(i / cols, j / rows))
        if (!i || !j) continue
        const d = start + j * (cols + 1) + i
        const a = d - cols - 2
        indices.push(a, a + 1, d, a, d, d - 1)
      }
    }
  }

  // Interpolate the centreline, depth and radius together (Catmull–Rom).
  function sample(points, t) {
    const u = Math.min(1, Math.max(0, t)) * (points.length - 1)
    const k = Math.min(Math.floor(u), points.length - 2)
    const f = u - k
    const a = points[Math.max(0, k - 1)]
    const b = points[k], c = points[k + 1]
    const d = points[Math.min(k + 2, points.length - 1)]
    return b.map((v, i) => v + .5 * f * (c[i] - a[i] + f * (
      2 * a[i] - 5 * v + 4 * c[i] - d[i] + f * (3 * (v - c[i]) + d[i] - a[i])
    )))
  }

  // Sweep circular stems and flattened, tapering sepals along 3D curves.
  function stem(path, thickness = 1) {
    surface(16, 7 * (path.length - 1), (u, v) => {
      const [x, y, z, r] = sample(path, v)
      const [ax, ay] = sample(path, v - .001)
      const [bx, by] = sample(path, v + .001)
      const theta = Math.atan2(by - ay, bx - ax)
      const arc = 2 * Math.PI * u
      const w = r * Math.cos(arc)
      return [x - w * Math.sin(theta), y + w * Math.cos(theta), z + r * Math.sin(arc) * thickness]
    })
  }

  stem([[1004,1115,0,12],[991,990,2,14],[989,917,4,17],[994,742,0,17],
    [976,584,4,15],[968,469,9,15],[971,374,16,14],[978,310,24,17]])
  stem([[978,320,24,16],[932,272,6,12],[878,222,-8,11],[835,206,-18,10],
    [804,219,-25,10],[786,249,-31,12],[774,289,-35,22]])
  stem([[970,319,24,16],[1040,279,47,12],[1106,257,72,11],[1142,260,90,11],
    [1165,282,108,11],[1177,314,119,13],[1186,353,132,23]])
  stem([[987,932,6,14],[944,850,40,10],[910,808,57,10],[882,784,67,11]])
  stem([[992,739,0,14],[1037,681,-30,10],[1074,649,-57,10],[1119,628,-78,15]])

  // Each leaf section stores x, top, midrib, bottom and depth of the vein.
  // The curl changes across the blade, from the petiole out to the tip.
  function leaf(sections, twist) {
    surface(24, 80, (u, v) => {
      const [x, top, rib, bottom, depth] = sample(sections, v)
      const side = u * 2 - 1
      const y = rib + (side > 0 ? bottom - rib : rib - top) * side
      const z = depth + Math.sin(v * Math.PI) * (twist * side - 49 * side * side)
      return [x, y, z]
    })
  }
  leaf([[892,772,784,797,66],[868,729,777,825,85],[833,694,774,844,107],
    [788,672,775,858,126],[726,663,781,889,150],[670,674,790,894,162],
    [616,695,808,901,158],[560,733,829,898,148],[492,807,854,889,110],
    [442,866,877,898,70],[402,899,900,901,45]], 69)
  leaf([[1071,646,648,649,-60],[1095,582,628,652,-72],[1142,540,629,652,-86],
    [1186,527,639,670,-108],[1237,538,641,688,-137],[1280,554,634,698,-165],
    [1323,591,638,710,-176],[1381,621,662,712,-166],[1422,657,690,724,-151],
    [1470,716,724,740,-130],[1506,764,765,766,-114]], -53)

  function tomato(x, y, z, width, height) {
    surface(96, 56, (u, v) => {
      const lat = Math.PI * (v - .5)
      const lng = 2 * Math.PI * u
      const radius = width * Math.cos(lat) * (1 + .009 * Math.cos(5 * lng))
      return [x + radius * Math.cos(lng), y + height * Math.sin(lat), z + radius * Math.sin(lng)]
    })
  }
  tomato(772, 415, -48, 124, 120)
  tomato(1153, 454, 103, 117, 110)

  const sepal = points => stem(points, .32)
  sepal([[777,288,-26,19],[731,291,-37,11],[666,291,-65,9],[615,282,-85,7],[579,263,-92,0]])
  sepal([[772,289,-28,18],[820,283,-80,16],[853,259,-104,10],[866,222,-110,1]])
  sepal([[778,293,8,16],[832,300,21,11],[884,288,29,7],[916,264,31,1]])
  sepal([[779,293,9,17],[738,301,24,12],[700,290,34,10],[685,263,38,1]])
  sepal([[1183,342,135,19],[1145,332,89,14],[1125,288,64,12],[1117,214,48,1]])
  sepal([[1187,346,126,18],[1241,345,88,12],[1299,322,58,11],[1328,277,45,1]])
  sepal([[1183,346,142,16],[1123,342,159,12],[1080,320,161,9],[1071,287,166,1]])
  sepal([[1185,351,156,18],[1233,370,175,12],[1282,380,187,9],[1326,367,200,1]])
  sepal([[1185,343,154,19],[1184,364,186,17],[1175,389,208,0]])

  return { vertices: new Float32Array(positions), indices: new Uint16Array(indices) }
}

const vertexShader = `#version 300 es
in vec3 position;
uniform vec2 aim;
out vec2 uv;
out vec3 point;
void main() {
  uv = clamp(position.xy / vec2(1920.,1080.), 0., 1.);
  vec3 p = position - vec3(990., 660., 0.);
  // Keep the base fixed. Yaw exposes the rounded fruit and the opposite
  // twists of the leaves. Bend increases toward the unsupported tip.
  float h = clamp((1080. - position.y) / 920., 0., 1.);
  vec2 angle = aim * vec2(.32, -.155) * smoothstep(0., .45, h);
  vec2 c = cos(angle), s = sin(angle);
  p.xz = mat2(c.x, -s.x, s.x, c.x) * p.xz;
  p.yz = mat2(c.y, -s.y, s.y, c.y) * p.yz;
  p.x += aim.x * 92. * h * h;
  p.y += aim.y * 31. * h;
  point = p;
  vec2 screen = (p.xy + vec2(990.,660.)) / vec2(960.,-540.);
  gl_Position = vec4(screen + vec2(-1.,1.), -p.z / 600., 1.);
}`

const fragmentShader = `#version 300 es
precision highp float;
uniform sampler2D photo;
uniform vec2 aim;
in vec2 uv;
in vec3 point;
out vec4 color;
void main() {
  vec3 n = normalize(cross(dFdx(point), dFdy(point)));
  if (n.z < 0.) n = -n;
  vec3 base = texture(photo, uv).rgb;
  float light = 1. + dot(n.xy, aim * vec2(.13, .08));
  color = vec4(base * light, 1.);
}`

export function createTomatoModel(canvas, photo) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) return null
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const elements = gl.createBuffer()
  const texture = gl.createTexture()
  function dispose() {
    gl.deleteTexture(texture)
    gl.deleteBuffer(elements)
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
  }
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragmentShader]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const { vertices, indices } = tomatoMesh()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, photo)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.enable(gl.DEPTH_TEST)
    const aim = gl.getUniformLocation(program, 'aim')
    function draw(x, y) {
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.uniform2f(aim, x, y)
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0)
    }
    draw(0, 0)
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('Tomato texture unavailable')
    return { draw, dispose }
  } catch (error) {
    dispose()
    console.warn('Showing the mature tomato photograph.', error)
    return null
  }
}
