/** The little of WebGL 2 that the simulations share: programs that fill a texture or draw a net of triangles, pairs of textures to read from and write to, and numbers that travel to and from the graphics card. */
const VERTEX = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
`

// Four soft reads make a smooth curve between the points of a coarse texture.
export const SOFT = `vec4 soft(sampler2D t, vec2 at){ vec2 n = vec2(textureSize(t, 0)), x = at * n - .5, f = fract(x); x -= f;
vec2 f2 = f * f, f3 = f2 * f, a = (1. - 3. * f + 3. * f2 - f3) / 6., b = (4. - 6. * f2 + 3. * f3) / 6., d = f3 / 6., c = 1. - a - b - d, s = a + b, r = c + d, l = (x - .5 + b / s) / n, h = (x + 1.5 + d / r) / n;
return (texture(t, l) * s.x + texture(t, vec2(h.x, l.y)) * r.x) * s.y + (texture(t, vec2(l.x, h.y)) * s.x + texture(t, h) * r.x) * r.y; }
`
// The same with a sharper curve, for things that must stay thin on their way. It can go a little below zero.
export const SHARP = `vec4 sharp(sampler2D t, vec2 at){ vec2 n = vec2(textureSize(t, 0)), x = at * n, m = floor(x - .5) + .5, f = x - m;
vec2 a = f * (-.5 + f * (1. - .5 * f)), b = 1. + f * f * (-2.5 + 1.5 * f), c = f * (.5 + f * (2. - 1.5 * f)), d = f * f * (-.5 + .5 * f), s = b + c, k = (m + c / s) / n, l = (m - 1.) / n, r = (m + 2.) / n;
vec4 o = texture(t, vec2(k.x, l.y)) * s.x * a.y + (texture(t, vec2(l.x, k.y)) * a.x + texture(t, k) * s.x + texture(t, vec2(r.x, k.y)) * d.x) * s.y + texture(t, vec2(k.x, r.y)) * s.x * d.y;
return o / (s.x * a.y + (a.x + s.x + d.x) * s.y + s.x * d.y); }
`

/** Answers undefined on a device that cannot calculate with fractions in textures. */
export function graphics(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: false })
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return
  gl.getExtension('OES_texture_float_linear')
  const shader = (type, source) => {
    const made = gl.createShader(type)
    gl.shaderSource(made, source)
    gl.compileShader(made)
    if (!gl.getShaderParameter(made, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(made))
    return made
  }
  const vertex = shader(gl.VERTEX_SHADER, VERTEX)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  function link(first, second, draw) {
    const made = gl.createProgram()
    gl.attachShader(made, first)
    gl.attachShader(made, shader(gl.FRAGMENT_SHADER, second))
    gl.bindAttribLocation(made, 0, 'p')
    gl.linkProgram(made)
    if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(made))
    const places = {}
    return (target, values) => {
      gl.useProgram(made)
      let unit = 0
      for (const [name, value] of Object.entries(values)) {
        const place = (places[name] ??= gl.getUniformLocation(made, name))
        if (value.texture) {
          gl.activeTexture(gl.TEXTURE0 + unit)
          gl.bindTexture(gl.TEXTURE_2D, value.texture)
          gl.uniform1i(place, unit++)
        } else if (Array.isArray(value)) gl[`uniform${value.length}f`](place, ...value)
        else gl.uniform1f(place, value)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null)
      gl.viewport(0, 0, target?.width ?? canvas.width, target?.height ?? canvas.height)
      draw()
    }
  }
  /** `run(target, values)` fills a texture, or the canvas when there is no target. */
  const program = (body) => link(vertex, HEAD + body, () => gl.drawArrays(gl.TRIANGLES, 0, 3))
  /** The same for a net of `across` by `up` squares. The vertex code gets `uv` for each corner, and where triangles overlap their light adds up. */
  const net = (across, up, place, body) =>
    link(shader(gl.VERTEX_SHADER, `#version 300 es
precision highp float; precision highp sampler2D;
vec2 corner(){ int cell = gl_VertexID / 6, k = gl_VertexID % 6; ivec2 c = ivec2(cell % ${across}, cell / ${across}) + ivec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5); return vec2(c) / vec2(${across}., ${up}.); }
${place}`), `#version 300 es
precision highp float; precision highp sampler2D;
${body}`, () => {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.drawArrays(gl.TRIANGLES, 0, across * up * 6)
      gl.disable(gl.BLEND)
    })
  function plain(width, height) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, name, value)
    if (width) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
    return texture
  }
  function surface(width, height) {
    const texture = plain(width, height)
    const buffer = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.clearColor(0, 0, 0, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { texture, buffer, width, height, size: [1 / width, 1 / height] }
  }
  /** `now` is read while `next` is written, then they change places. */
  function pair(width, height) {
    const both = { now: surface(width, height), next: surface(width, height) }
    both.swap = () => ([both.now, both.next] = [both.next, both.now])
    both.clear = () => {
      for (const one of [both.now, both.next]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, one.buffer)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }
    }
    return both
  }
  /** A texture that is filled with numbers from here, four for each point. */
  function numbers(width, height) {
    const texture = plain(width, height)
    return {
      texture, size: [1 / width, 1 / height],
      load(values) {
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, values)
      },
    }
  }
  /** A texture that shows a drawing. */
  function picture() {
    const texture = plain()
    return {
      texture,
      load(drawing) {
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawing)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      },
    }
  }
  /** Brings the numbers of a small surface back without waiting: `ask()` starts, and a later `answer()` has them, or undefined. */
  function reader(from) {
    const store = gl.createBuffer(), values = new Float32Array(from.width * from.height * 4)
    let sent
    return {
      ask() {
        if (sent) return
        gl.bindFramebuffer(gl.FRAMEBUFFER, from.buffer)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store)
        gl.bufferData(gl.PIXEL_PACK_BUFFER, values.byteLength, gl.STREAM_READ)
        gl.readPixels(0, 0, from.width, from.height, gl.RGBA, gl.FLOAT, 0)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        sent = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
        gl.flush()
      },
      answer() {
        if (!sent || gl.getSyncParameter(sent, gl.SYNC_STATUS) !== gl.SIGNALED) return
        gl.deleteSync(sent)
        sent = undefined
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, store)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, values)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        return values
      },
    }
  }
  return { program, net, surface, pair, numbers, picture, reader }
}
