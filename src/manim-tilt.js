// Leans a rendered block back or aside in perspective. A 2D canvas cannot do that, so the
// picture is drawn once more as a textured rectangle in WebGL.

let gl = null;
let buffer = null;

function setup() {
  const canvas = document.createElement('canvas');
  gl = canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, 'attribute vec3 point; attribute vec2 uv; varying vec2 at; void main() { at = uv; gl_Position = vec4(point.xy, 0.0, point.z); }'],
    [gl.FRAGMENT_SHADER, 'precision mediump float; uniform sampler2D picture; varying vec2 at; void main() { gl_FragColor = texture2D(picture, at); }'],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (const [name, size, offset] of [['point', 3, 0], ['uv', 2, 12]]) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 20, offset);
  }
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
}

/**
 * `frame` turned by `x` and `y` degrees about its own middle: the top leans away for a
 * positive x, the right side for a positive y. The result is twice as large as the frame,
 * centred on the same point; null if WebGL is not available.
 */
export function tiltedFrame(frame, x, y, side = Math.max(frame.width, frame.height)) {
  if (!gl || gl.isContextLost()) setup();
  if (!gl) return null;
  const { width, height } = frame;
  const canvas = gl.canvas;
  if (canvas.width !== width * 2 || canvas.height !== height * 2) Object.assign(canvas, { width: width * 2, height: height * 2 });
  const [a, b] = [x * Math.PI / 180, y * Math.PI / 180];
  // `side` is that of the output frame, so a wider recording leans no differently.
  const eye = side * 1.8;
  const corner = (u, v) => {
    const [px, py] = [(u - 0.5) * width, (0.5 - v) * height];
    // Turned about the horizontal axis first, then the vertical one.
    const [ty, tz] = [py * Math.cos(a), -py * Math.sin(a)];
    const [qx, qz] = [px * Math.cos(b) - tz * Math.sin(b), px * Math.sin(b) + tz * Math.cos(b)];
    // z grows away from the viewer; w makes the picture shrink with it, texture included.
    const w = Math.max(0.05, (eye + qz) / eye);
    return [qx / width, ty / height, w, u, v];
  };
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)].flat()), gl.STREAM_DRAW);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return canvas;
}
