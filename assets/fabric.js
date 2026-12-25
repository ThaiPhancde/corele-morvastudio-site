/* The cloth. On the collection page it is a sheet of the top's own knit that hangs behind the top, turns
   around its left side and comes back in front of it. The top itself stays an ordinary picture under this canvas and is never
   bent: where the cloth is behind it, the canvas is cut out along the top's outline. On the home page and in the fabric
   chapter the same sheet fills the screen. window.CORELE_TILES is made by build.py from the photos. */
(() => {
  "use strict";
  const ACROSS = 320, DOWN = 36, MAX_PIXELS = 1e6;

  const VERTEX = `#version 300 es
  precision highp float;
  in vec2 grid;
  uniform vec4 path;        // turn x, far end x, radius of the turn (and so depth), part of the sheet shown: 0 all, 1 the near side
  uniform vec4 fold;        // folds per unit, depth, draught, zoom. One unit is half the canvas' height
  uniform vec4 edge;        // height of the upper edge behind and in front, where it starts and stops falling
  uniform vec3 eye;         // sideways, up, distance; the top's own plane (z = 0) stays put
  uniform vec2 drape;       // how far a fold gathers over itself, how light its shaded side stays
  uniform float half_width, time, front, ripple;
  out vec3 normal, place;
  out vec2 cloth;
  out vec2 along;           // how far below the upper edge, crest of the fold

  // a sheet that fills the screen: a few wide folds from the lower left to the upper right, as in the photo of the fabric.
  // They run out toward the lower left, where the words are; edge.z says how much of them is left there
  vec3 lay(vec2 g, out vec2 at) {
    vec2 p = vec2(mix(path.x, path.y, g.x), mix(2.1, -2.1, g.y)), across = vec2(.80, -.60);
    float u = dot(p, across), l = dot(p, vec2(.60, .80));
    float phi = u * fold.x + .55 * sin(l * .9 + .6 + time * .10) + .35 * sin(u * 1.3 - time * .07) + fold.z * sin(l * 2.1 - time * .16);
    float d = (p.x - front) * 2.6;
    float rest = mix(edge.z, 1., smoothstep(-.30, .62, .42 * p.x / half_width + .55 * p.y));
    float wave = sin(phi) + .28 * sin(phi * 1.83 + 2.1);
    p -= across * fold.y * drape.x * rest * (cos(phi) + .2 * cos(phi * 1.83 + 2.1));       // each fold leans over its shaded side
    at = vec2(1., mix(.8, .5 + .5 * sin(phi + .5), rest));
    return vec3(p, fold.y * rest * wave + ripple * .11 * exp(-d * d));
  }

  vec3 hang(vec2 g, out vec2 at) {
    if (path.w > .5) return lay(g, at);
    float s = mix(g.x * 2. - 1., g.x, path.w), v = g.y;    // s < 0 behind the top, s > 0 in front
    float quarter = path.z * 1.5708;
    float a = (path.y - path.x - path.z + quarter) * s;    // distance along the cloth: half a circle, straight on both sides
    float angle = clamp(a / path.z, -1.5708, 1.5708);
    vec2 t = vec2(sin(angle), cos(angle)), n = vec2(-t.y, t.x);
    vec2 p = vec2(path.x + path.z * (1. - cos(angle)) + max(abs(a) - quarter, 0.), path.z * sin(angle));
    float fall = smoothstep(edge.z, edge.w, s);
    float calm = mix(smoothstep(quarter * .3, quarter * (half_width < .7 ? 1.15 : 1.4), abs(a)), 1., path.w);   // the folds rest where the cloth turns, or it would kink
    float wander = .24 * sin(a * 2.3 + 1.3 + time * .10) + .28 * sin(a * .83 - time * .06);
    float phi = (a + wander * calm) * fold.x;
    float top = mix(edge.x + .055 * sin(a * 1.9 + 1.2 + time * .11) + .06 * s, edge.y + .16 * s * s, fall)
      + calm * (.026 * sin(phi) + .010 * sin(phi * 1.83 + 2.1)) * mix(.6, 1., fall);   // the edge rises and dips with the folds
    phi += .06 * fold.x * v * sin(v * 2.4 + a * 1.3 - time * .12);
    float low = mix(.72, 1., v);
    float wave1 = sin(phi), wave2 = sin(phi * 1.83 + 2.1 + v * .8), wave3 = sin(phi * .41 - time * .14);
    float depth = fold.y * low * mix(1.35, 1., fall) * mix(.25, 1., calm);
    float out_ = depth * (wave1 + .38 * wave2 + .25 * wave3) + fold.z * v * sin(a * 1.15 + v * 1.9 - time * .33);
    float in_ = depth * drape.x * (cos(phi) + .2 * cos(phi * 1.83 + 2.1 + v * .8));
    p += n * out_ - t * in_;
    p.x += v * v * mix(mix(-.10, .16, smoothstep(-.2, .3, s)), -.75, path.w) + .06 * v * sin(v * 2.1 + a * .5 - time * .2);
    float d = (p.x - front) * 2.6;
    p += n * ripple * .11 * exp(-d * d);                   // the change of color lifts the cloth as it passes
    float y = mix(top, -1.45, v);
    at = vec2(top - y, .5 + .5 * wave1);
    return vec3(p.x, y, p.y);
  }

  void main() {
    vec2 unused;
    vec3 p = hang(grid, along);
    normal = cross(hang(grid + vec2(.001, 0.), unused) - p, hang(grid + vec2(0., .004), unused) - p);
    place = p;
    cloth = vec2((path.y - path.x) * mix(grid.x * 2. - 1., grid.x, path.w), p.y);
    float w = eye.z - p.z;
    gl_Position = vec4((p.x * eye.z - eye.x * p.z) * fold.w / half_width, (p.y * eye.z - eye.y * p.z) * fold.w, 0., w);
  }`;

  const FRAGMENT = `#version 300 es
  precision highp float;
  in vec3 normal, place;
  in vec2 cloth;
  in vec2 along;
  uniform sampler2D knit, slub, outline, shadow;
  uniform vec3 before, after, before_slub, after_slub, before_room, after_room;
  uniform vec3 eye;
  uniform vec4 path;
  uniform vec2 drape;
  uniform vec4 top;         // the top's middle and half size
  uniform vec3 loop;        // tiles per unit, how strongly the loops show, how strongly the slub does
  uniform vec2 pixels;
  uniform float half_width, front, pass_, melt, dot_;       // dot_: canvas pixels in one CSS pixel
  out vec4 color;

  vec2 on_top(vec2 p) { return vec2(p.x - top.x, top.y - p.y) / top.zw / 2.8 + .5; }   // the pictures have a fifth of margin

  void main() {
    vec2 screen = (gl_FragCoord.xy / pixels * 2. - 1.) * vec2(half_width, 1.);
    float is_top = smoothstep(.70, 1., texture(outline, on_top(screen)).r);
    is_top *= 1. - smoothstep(.60, .84, (top.y - screen.y) / top.w);     // the page fades the top's hem out behind the near cloth, too
    float down = along.x / max(fwidth(along.x), 1e-5);     // pixels below the upper edge
    float rim = clamp(down, 0., 1.);
    float floor_ = mix(1., smoothstep(0., .13, gl_FragCoord.y / pixels.y), melt);     // an opening cloth melts into the page below

    if (pass_ > .5) {                                      // the shade the near cloth throws on the top, just past its edge
      color = vec4(.10, .07, .05, 1.) * smoothstep(0., .10, along.x) * step(0., place.z) * is_top * floor_ * .20;
      return;
    }

    vec3 n = normalize(normal);
    vec3 toward = normalize(eye - place);
    n *= sign(dot(n, toward));
    float facing = dot(n, toward);
    float turn = smoothstep(-.12, .12, front - place.x);
    vec3 yarn = mix(before, after, turn);
    float dark = smoothstep(.6, .2, yarn.g);
    vec3 which = mix(before_slub, after_slub, turn);        // the streaks at the size they have on the top, and once larger so they never line up
    float grain = .7 * dot(texture(slub, cloth * 2.9).rgb, which) + .5 * dot(texture(slub, cloth.yx * vec2(.9, .23) + .37).rgb, which) - .6;
    vec2 ribs = mix(cloth, mat2(.94, -.34, .34, .94) * cloth, path.w);
    vec2 at = ribs * vec2(1., .86) * loop.x;                // two samples, whole loops apart, so the tile never shows
    float patch_ = smoothstep(.35, .65, .5 + .5 * sin(at.x * 1.7 + 2.3 * sin(at.y * .9)) * sin(at.y * 1.3 + 1.1));
    float loops = mix(texture(knit, at).r, texture(knit, at + vec2(.375, .3333)).r, patch_) - .5;

    // one wide soft light, above and to the left; the knit is matte, so there is no highlight
    float lit = .5 + .5 * dot(n, normalize(vec3(-.56, .42, .72)));
    lit = lit * lit * (3. - 2. * lit);
    lit = mix(.42, lit, smoothstep(0., .25, facing));      // where a fold is seen edge on, its two sides meet in one tone
    float shelter = mix(.72, 1., along.y);                 // the bottom of a fold sees less of the room
    float behind = smoothstep(.06, -.10, place.z);
    vec2 thrown = place.xy + vec2(-.067, .08) * (.35 - place.z);
    float close = max(texture(shadow, on_top(thrown)).r, .8 * texture(shadow, on_top(place.xy)).r);
    shelter *= 1. - .55 * behind * close;
    vec3 shade = yarn * mix(max(yarn * mix(vec3(1.), yarn, path.w) * drape.y, dark * vec3(.66)), vec3(1.05, 1.04, 1.02) + .07 * path.w, lit * shelter) + dark * .05 * lit * shelter;
    shade *= 1. - .16 * behind * close * (1. - dark);
    shade *= 1. + (loop.y * loops + loop.z * grain) * (1. - dark);
    shade += dark * (.10 * grain + loop.y * .55 * loops) * (.4 + .6 * lit);          // on black, yarn shows as light
    // the far cloth takes the tone of the room: a pale cloth sinks into shade, a black one into light, so the top reads against it
    vec3 room = mix(before_room, after_room, turn);
    shade = mix(shade, room, behind * smoothstep(.0, .6, -place.z) * mix(.50, .16, dark) * mix(.55, 1., lit * shelter));

    float thin = mix(.30, .27, dark) * (1. - min(loop.y, .3) * 1.6 * loops - .3 * grain);  // lightly semi-sheer, as in the photo of the hand
    float near = step(0., place.z) * (1. - path.w);
    thin *= 1. - near * smoothstep(.0, .02, along.x);      // the near cloth hides the sleeve behind it
    float cover = 1. - pow(clamp(thin, 0., 1.), 1. / max(facing, .30));
    float hem = 1. - smoothstep(1.6, 3., down / dot_);     // the rolled edge, two or three pixels wide: on black it catches the light
    shade = mix(shade, shade * .95 + dark * .055, hem);
    cover = mix(cover, max(cover, .80), hem) * rim * floor_;
    cover *= mix(1., 1. - is_top, step(place.z, 0.));      // behind the top
    color = vec4(shade, 1.) * cover;
  }`;

  const ROOM = { black: [.93, .89, .84], mint: [.48, .58, .51], blue: [.50, .60, .71] };

  const load = (src) => new Promise((done, fail) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = fail;
    image.src = src;
  });

  window.CoreleFabric = async (first) => {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { antialias: true, depth: false, stencil: false, powerPreference: "low-power" });
    if (!gl) return null;
    const tiles = window.CORELE_TILES, samplers = ["knit", "slub", "outline", "shadow"];
    const images = await Promise.all(samplers.map((name) => load(tiles[name])));
    const at = {};
    let count = 0;

    function setUp() {
      const program = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.bindAttribLocation(program, 0, "grid");
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) || "the shaders do not link");
      gl.useProgram(program);
      for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
        const { name } = gl.getActiveUniform(program, i);
        at[name] = gl.getUniformLocation(program, name);
      }
      const points = [], faces = [], side = DOWN + 1;       // drawn from the far end to the near one, so near cloth covers far cloth
      for (let x = 0; x <= ACROSS; x++) for (let y = 0; y <= DOWN; y++) points.push(x / ACROSS, (y / DOWN) ** 1.3);
      for (let x = 0; x < ACROSS; x++) for (let y = 0; y < DOWN; y++) {
        const a = x * side + y;
        faces.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
      count = faces.length;
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
      const finer = gl.getExtension("EXT_texture_filter_anisotropic");
      images.forEach((image, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (unit < 2 && finer) gl.texParameteri(gl.TEXTURE_2D, finer.TEXTURE_MAX_ANISOTROPY_EXT, 4);
        if (unit > 1) for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
        gl.uniform1i(at[samplers[unit]], unit);
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    setUp();
    canvas.addEventListener("webglcontextlost", (event) => event.preventDefault());
    canvas.addEventListener("webglcontextrestored", setUp);

    const channel = { black: [1, 0, 0], mint: [0, 1, 0], blue: [0, 0, 1] };
    const yarn = (key) => tiles.mean[key].map((c) => c / 255);
    // written by scene.js; lengths in units of half the canvas' height, from its middle
    const state = { path: [-1, 2, .5, 0], fold: [9, .066, .05, 1], loop: [6.2, .11, .08], edge: [1.4, -.4, -.3, .3], top: [0, 0, 1, 1], eye: [0, 0, 3.2], before: first, after: first, front: 99, ripple: 0, melt: 0, drape: [.46, .76], quality: 1 };
    let half = 1, dot = 1;

    return {
      canvas, state,
      resize(width, height) {
        const scale = Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (width * height))) * state.quality;
        canvas.width = Math.floor(width * scale);
        canvas.height = Math.floor(height * scale);
        half = width / height;
        dot = scale;
      },
      draw(time) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const name of ["path", "fold", "edge", "top"]) gl.uniform4fv(at[name], state[name]);
        gl.uniform3fv(at.eye, state.eye);
        gl.uniform2fv(at.drape, state.drape);
        gl.uniform2f(at.pixels, canvas.width, canvas.height);
        gl.uniform3fv(at.loop, state.loop);
        gl.uniform1f(at.half_width, half);
        gl.uniform1f(at.dot_, dot);
        gl.uniform1f(at.time, time);
        gl.uniform1f(at.front, state.front);
        gl.uniform1f(at.ripple, state.ripple);
        gl.uniform1f(at.melt, state.melt);
        gl.uniform3fv(at.before, yarn(state.before));
        gl.uniform3fv(at.after, yarn(state.after));
        gl.uniform3fv(at.before_slub, channel[state.before]);
        gl.uniform3fv(at.after_slub, channel[state.after]);
        gl.uniform3fv(at.before_room, ROOM[state.before]);
        gl.uniform3fv(at.after_room, ROOM[state.after]);
        gl.uniform1f(at.pass_, 0);
        if (state.path[3]) return gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        const near = Math.floor(ACROSS / 2) * DOWN * 6;
        gl.drawElements(gl.TRIANGLES, near, gl.UNSIGNED_SHORT, 0);
        gl.uniform1f(at.pass_, 1);
        state.edge[1] += .075;                              // the same near cloth, a little higher: its shade on the top
        gl.uniform4fv(at.edge, state.edge);
        gl.drawElements(gl.TRIANGLES, count - near, gl.UNSIGNED_SHORT, near * 2);
        state.edge[1] -= .075;
        gl.uniform4fv(at.edge, state.edge);
        gl.uniform1f(at.pass_, 0);
        gl.drawElements(gl.TRIANGLES, count - near, gl.UNSIGNED_SHORT, near * 2);
      },
    };
  };
})();
