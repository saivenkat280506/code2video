/** The little of WebGL 2 that the simulations share: programs that fill a texture, and pairs of textures to read from and write to. */
const VERTEX = `#version 300 es
in vec2 p; out vec2 uv;
void main(){ uv = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`
const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; out vec4 o;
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

  /** `run(target, values)` fills a texture, or the canvas when there is no target. */
  function program(body) {
    const made = gl.createProgram()
    gl.attachShader(made, vertex)
    gl.attachShader(made, shader(gl.FRAGMENT_SHADER, HEAD + body))
    gl.bindAttribLocation(made, 0, 'p')
    gl.linkProgram(made)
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
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  }
  function surface(width, height) {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_2D, name, value)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null)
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
  return { program, surface, pair }
}
