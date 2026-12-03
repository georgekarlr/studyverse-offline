import type { GameModuleRecord } from '../../src/types/study';

// Developer-only fixture. Uses the existing Vanilla source compiler and P04
// message boundary, not a new rendering adapter or production engine option.
export const P05_WEBGL_SOURCE = String.raw`
export function renderGame(ctx) {
  const title = document.createElement('h2');
  title.textContent = 'Native WebGL verification';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:180px;max-width:480px';
  ctx.container.append(title, canvas);
  const gl = canvas.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Native WebGL unavailable on this browser.');
  let program = null, buffer = null, vertex = null, fragment = null, observer = null;
  let disposed = false;
  function shader(type, source) {
    const s = gl.createShader(type);
    if (!s) throw new Error('Shader allocation failed.');
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(s) || 'Shader compile failed.';
      gl.deleteShader(s);
      throw new Error(message);
    }
    return s;
  }
  function dispose(report) {
    if (disposed) return;
    disposed = true;
    if (observer) observer.disconnect();
    window.removeEventListener('resize', draw);
    window.removeEventListener('message', onHost);
    window.removeEventListener('pagehide', onHide);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.useProgram(null);
    if (buffer) gl.deleteBuffer(buffer);
    if (program) gl.deleteProgram(program);
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    const released = (!buffer || !gl.isBuffer(buffer)) && (!program || !gl.isProgram(program));
    if (report) console.log(released ? 'P05_GPU_OBJECTS_RELEASED' : 'P05_GPU_RELEASE_FAILED');
    // Best effort only; the browser owns final GPU/context reclamation.
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  }
  function onHide() { dispose(false); }
  function draw() {
    if (disposed || gl.isContextLost()) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.min(640, Math.round(rect.width)));
    const height = Math.max(1, Math.min(360, Math.round(rect.height)));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const pixel = new Uint8Array(4);
    gl.readPixels(Math.floor(width / 2), Math.floor(height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (gl.getError() !== gl.NO_ERROR || pixel[1] < 100) throw new Error('WebGL pixel readback failed.');
    console.log('P05_DRAW_OK:' + width + 'x' + height);
  }
  function onHost(event) {
    if (event.source !== window.parent || !event.data) return;
    if (event.data.type === 'P05_PROBE_DISPOSE') dispose(true);
  }
  try {
    vertex = shader(gl.VERTEX_SHADER, 'attribute vec3 a_position; void main(){gl_Position=vec4(a_position,1.0);}');
    fragment = shader(gl.FRAGMENT_SHADER, 'precision mediump float; void main(){gl_FragColor=vec4(0.1,0.8,0.4,1.0);}');
    program = gl.createProgram();
    if (!program) throw new Error('WebGL program allocation failed.');
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('WebGL program link failed.');
    buffer = gl.createBuffer();
    if (!buffer) throw new Error('WebGL buffer allocation failed.');
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.8,-0.8,0.1, 0.8,-0.8,0.3, 0,0.8,0.5]), gl.STATIC_DRAW);
    window.addEventListener('pagehide', onHide);
    window.addEventListener('message', onHost);
    if (typeof ResizeObserver === 'function') {
      observer = new ResizeObserver(draw);
      observer.observe(canvas);
    } else window.addEventListener('resize', draw);
    draw();
    // Check the actual opaque-origin and storage boundary without reading host data.
    let parentBlocked = false, storageBlocked = false;
    try { void window.parent.document; } catch (_) { parentBlocked = true; }
    try { void window.localStorage; } catch (_) { storageBlocked = true; }
    if (parentBlocked && storageBlocked) console.log('P05_OPAQUE_ORIGIN_OK');
    else throw new Error('Expected opaque-origin sandbox isolation.');
    // A synthetic data URL stays local. The existing connect-src 'none'
    // policy should deny it. No external request is attempted.
    fetch('data:text/plain,p05-local-csp-probe').then(
      function() { console.error('P05_CSP_UNEXPECTED_ALLOW'); },
      function() { console.log('P05_CSP_CONNECT_BLOCKED'); }
    );
    // Disposable sample only: exercise an immediate legacy startup submission.
    ctx.submit({kind:'single_choice', choiceId:ctx.item.content.options[0].id});
  } catch (error) {
    dispose(false);
    throw error;
  }
}
`;

export function createP05WebGlFixture(): GameModuleRecord {
  return {
    id: 'p05_dev_webgl_fixture',
    name: 'Native WebGL verification',
    bundle_name: null,
    description: 'Disposable developer-only graphics probe',
    game_type: 'standard_study',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    installed: false,
    is_builtin: false,
    source_code: P05_WEBGL_SOURCE,
    files: [{ path: 'src/main.js', content: P05_WEBGL_SOURCE }],
    entry_file: 'src/main.js',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
}
