// Fictional grid only. No radar files, event coordinates or network access.
export function sampleStorm(field) {
  const gates = [];
  for (let z = 0; z <= 14; z++)
    for (let i = -108; i <= 108; i++)
      for (let j = -108; j <= 108; j++) {
        let v = field(i / 2, j / 2, z);
        if (v >= 20) gates.push(i / 2, j / 2, z, v, z + 1, 0);
      }

  return new Float32Array(gates);
}
export function mountStorm(root, palette, inspect) {
  const $ = (id) => root.querySelector('[data-lab="' + id + '"]'),
    read = (id) => Number($(id).value);
  const sky = $("sky"),
    c = sky.getContext("2d"),
    m = $("map").getContext("2d"),
    { sin, cos, PI, exp, pow } = Math;
  let seed = 741,
    r = () =>
      (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const noise = Float32Array.from({ length: 65536 }, r);
  function n(x, y) {
    let i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j;
    a *= a * (3 - 2 * a);
    b *= b * (3 - 2 * b);
    let k = (i & 255) + 256 * (j & 255),
      l = (k + 256) & 65535;
    return (
      (noise[k] * (1 - a) + noise[(k + 1) & 65535] * a) * (1 - b) +
      (noise[l] * (1 - a) + noise[(l + 1) & 65535] * a) * b
    );
  }
  function fb(x, y) {
    let s = 0,
      a = 0.5;
    for (let i = 0; i < 7; i++) {
      s += a * n(x, y);
      x = x * 2.07 + 16;
      y = y * 2.03 + 7;
      a *= 0.51;
    }
    return s;
  }
  const puffs = [];
  for (let i = 0; i < 8; i++) {
    const b = document.createElement("canvas");
    b.width = b.height = 192;
    const d = b.getContext("2d"),
      im = d.createImageData(192, 192);
    for (let y = 0, k = 0; y < 192; y++)
      for (let x = 0; x < 192; x++) {
        let u = x / 96 - 1,
          v = y / 96 - 1,
          f = fb(i * 17 + u * 2, v * 2),
          a = Math.min(
            1,
            Math.max(0, (1 - u * u - v * v) * 1.4 + f * 1.4 - 1.16),
          ),
          q = (i % 4) * 39 + f * 68 + u * 16 + v * 19;
        im.data.set([q - 13, q + 1, q + 12, a * a * 255], k);
        k += 4;
      }
    d.putImageData(im, 0, 0);
    puffs.push(b);
  }
  let T = 31,
    A = 0,
    W,
    H,
    playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    last = 0,
    kind = 0,
    dragging;
  function state() {
    let t = T / 60;
    return {
      power: Math.sin(PI * t) ** 1.3,
      shift: t * 60 - 30,
      wet: read("wet") / 100,
      spin: read("spin") / 100,
    };
  }
  function echo(x, y, z, s) {
    let a = x - s.shift - z * 0.46,
      b = y - s.shift * 0.38 - z * 0.25;
    let core = exp(-((a - 5) ** 2 / 130 + (b - 7) ** 2 / 69)),
      tail = exp(-((a - b * 0.84 - 5) ** 2 / 280 + (b - 15) ** 2 / 480)),
      hook =
        exp(-(((Math.hypot(a + 2, b) - 6) / 2.5) ** 2)) *
        Math.min(1, Math.max(0, 0.6 - a * 0.18 + b * 0.1));
    let f = n(x * 0.22 + T * 0.03, y * 0.22) * 11 + n(x * 0.6, y * 0.6) * 6;
    return Math.round(
      Math.max(core * 53, tail * (25 + s.wet * 16), hook * 42 * s.spin ** 0.3) *
        (s.power * 0.63 + 0.52) +
        f -
        z * 0.9 -
        2,
    );
  }
  function scope(s) {
    m.clearRect(0, 0, 240, 240);
    for (let j = -55; j < 55; j++)
      for (let i = -55; i < 55; i++) {
        if (i * i + j * j > 3025) continue;
        let v = echo(i, j, 0, s);
        if (v < 20) continue;
        m.fillStyle = palette[Math.min(10, Math.floor((v - 20) / 5))];
        m.fillRect(120 + i * 2, 120 - j * 2, 2, 2);
      }
    m.strokeStyle = "#b7e4e663";
    for (let i = 1; i <= 3; i++) {
      m.beginPath();
      m.arc(120, 120, i * 36, 0, PI * 2);
      m.stroke();
    }
    m.beginPath();
    m.moveTo(10, 120);
    m.lineTo(230, 120);
    m.moveTo(120, 10);
    m.lineTo(120, 230);
    m.stroke();
    m.strokeStyle = "#adfff3";
    m.beginPath();
    m.moveTo(120, 120);
    m.lineTo(120 + 108 * cos(T * 2), 120 + 108 * sin(T * 2));
    m.stroke();
  }
  function draw() {
    let s = state(),
      night = kind === 2,
      cam = $("camera").selectedIndex;
    W = sky.width;
    H = sky.height;
    let h = H * [0.753, 0.82, 0.68][cam],
      size = Math.min(H, W * 0.91) * [1, 1.28, 0.75][cam],
      X = W * 0.5 + size * 0.18 * sin(A + s.shift * 0.018),
      top = h - size * 0.52;
    seed = 37;
    function grad(y, end, colors) {
      let g = c.createLinearGradient(0, y, 0, end);
      colors.forEach((v, i) => g.addColorStop(i / (colors.length - 1), v));
      c.fillStyle = g;
      c.fillRect(0, y, W, end - y);
    }
    function puff(i, x, y, w, b, a) {
      c.globalAlpha = a;
      c.drawImage(puffs[i], x - w / 2, y - b / 2, w, b);
      c.globalAlpha = 1;
    }
    function line(x, y, u, v, col, width = 1) {
      c.strokeStyle = col;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(u, v);
      c.stroke();
    }
    grad(
      0,
      h,
      night
        ? ["#010715", "#102443", "#6573ab"]
        : ["#081625", "#334755", "#8c9493", "#ffca88"],
    );
    let sun = W * (0.74 + 0.17 * sin(A)),
      g = c.createRadialGradient(sun, h, 1, sun, h, H * 0.61);
    g.addColorStop(0, night ? "#7999ff99" : "#fff8ce");
    g.addColorStop(1, "#ff995500");
    c.fillStyle = g;
    c.fillRect(0, 0, W, h);
    for (let i = 0; i < 160; i++) {
      let x = r() * W,
        y = h * (0.2 + r() * 0.68);
      puff(1, x, y, H * 0.45, H * 0.075, r() * 0.16);
    }
    for (let i = 0; i < 96; i++) {
      let x = X + size * (r() - 0.73) * 1.2;
      line(
        x,
        top,
        x - size * 0.21,
        h,
        "rgba(22,40,57," + (0.014 + s.wet * 0.052) + ")",
        size * 0.048 * r(),
      );
    }
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 32; i++) {
        let a = (i * 2 * PI) / 32 + T * 0.04 + A + j * 0.73,
          b = 1 - j * 0.135;
        let x = X + cos(a) * b * W * 0.69,
          y =
            top +
            size * (0.04 + j * 0.049 + sin(a) * 0.055 + r() * 0.045) -
            Math.abs(x - X) * 0.13;
        puff(
          (i % 2) * 4 + (j === 0 ? 0 : j === 4 ? 2 : 1),
          x,
          y,
          W * 0.56,
          size * (0.34 - j * 0.03),
          0.69,
        );
      }
    for (let i = 0; i < 56; i++) {
      let x = r() * W;
      puff(
        (i % 2) * 4,
        x,
        top - size * 0.22 - r() * H * 0.4,
        W * 0.55,
        H * 0.57,
        0.58,
      );
    }
    if (night) {
      c.fillStyle = "#02102f90";
      c.fillRect(0, 0, W, h);
    }
    if (night && $("light").checked) {
      const glow = exp(-(((T % 6) - 3) ** 2) * 3),
        lx = X - size * 0.38,
        ly = top + size * 0.12;
      const halo = c.createRadialGradient(lx, ly, 0, lx, ly, size * 0.48);
      halo.addColorStop(0, "#bbd6ff");
      halo.addColorStop(1, "#749bff00");
      c.globalAlpha = glow * 0.6;
      c.fillStyle = halo;
      c.fillRect(0, 0, W, h);
      c.globalAlpha = glow;
      let bx = lx,
        by = ly;
      for (let j = 1; j <= 32; j++) {
        let dx = bx + (n(j, Math.floor(T / 6)) - 0.51) * size * 0.058,
          dy = ly + ((h - ly) * j) / 32;
        line(bx, by, dx, dy, "#a4bcff44", 6);
        line(bx, by, dx, dy, "#e2f5ff", 1.5);
        bx = dx;
        by = dy;
      }
      c.globalAlpha = 1;
    }
    function vortex(cx, k) {
      let power = s.power * (kind === 1 ? 0.35 : 1),
        len = size * 0.5 * power ** 0.55;
      for (let i = 0; i < 85; i++) {
        let u = i / 85,
          y = top + size * 0.036 + len * u,
          width =
            size *
            k *
            (0.48 * (1 - u) ** 3 + 0.051 + 0.07 * power + 0.065 * u ** 15);
        let x =
          cx +
          size *
            k *
            (0.12 * sin(u * 3 + A + T * 0.15) +
              0.019 * sin(8 * u + T * 0.8 + A) * u);
        for (let j = 0; j < 5; j++) {
          let a = j * 1.257 + T * s.spin * (2 + u * 1.8) + u * 14 + r() * 0.3;
          puff(
            ((i + j) % 2) * 4 + (cos(a) > 0.62 ? 2 : cos(a) > 0.1 ? 1 : 0),
            x + cos(a) * width * 0.31,
            y + sin(a) * width * 0.05,
            width * 0.85,
            width * 0.49,
            0.48 * power,
          );
        }
        if (i === 84 && power > 0.82)
          for (let j = 0; j < 64; j++) {
            let a = j + T * s.spin * 4;
            puff(
              (j % 2) * 4 + 1,
              x + sin(a) * width * r(),
              h - width * 0.12 * r(),
              width * 0.9,
              width * 0.41,
              0.39,
            );
          }
      }
    }
    if (kind === 2) vortex(X - size * 0.4, 0.46);
    vortex(X, 1);
    grad(
      h,
      H,
      night ? ["#17243b", "#020815"] : ["#77674a", "#393e32", "#0b1820"],
    );
    // Perspective height field. Rotate world coordinates through a fixed viewing frustum.
    const relief = read("relief") / 100;
    const ca = cos(A),
      sa = sin(A);
    const rows = 32,
      cols = 66;
    let back = [];
    for (let row = 0; row <= rows; row++) {
      const z = 1 / (0.032 + row / rows),
        ground = h + ((H - h) * 1.26) / z,
        next = [];
      for (let col = 0; col <= cols; col++) {
        const u = col / cols - 0.5,
          x = (u * z * W) / H,
          east = x * ca + z * sa,
          north = z * ca - x * sa;
        const hill =
          0.52 * n(east * 1.6, north * 1.6) +
          0.33 * n(east * 4, north * 4) +
          0.15 * n(east * 9, north * 9);
        const y = ground - (H * relief * (hill - 0.35) * 0.155) / (z + 0.25);
        const field = (Math.floor(east * 4) + Math.floor(north * 5)) & 1;
        const shade = 1 - 0.48 * exp(-((u - (X / W - 0.5)) ** 2) * 24);
        const tone =
          shade *
          (0.55 + 0.52 * hill + 0.065 * field) *
          (night ? 0.4 : 1) *
          (1 - (row / rows) * 0.59);
        next.push([u * W + W / 2, y]);
        if (row && col) {
          const l = next[col - 1],
            b = back[col - 1],
            d = back[col];
          c.beginPath();
          c.moveTo(b[0], b[1] - 1);
          c.lineTo(d[0] + 1, d[1] - 1);
          c.lineTo(u * W + W / 2 + 1, y);
          c.lineTo(l[0], l[1]);
          c.closePath();
          c.fillStyle =
            "rgb(" +
            Math.round(153 * tone) +
            "," +
            Math.round(135 * tone) +
            "," +
            Math.round(79 * tone + 16) +
            ")";
          c.fill();
        }
      }
      back = next;
    }
    for (let i = 0; i < W; i += 2) {
      let y = h - H * (0.016 * n(i * 0.01, 27) + r() * 0.007);
      line(i, y, i, h + 1, "#202c2c", 3);
    }
    for (let i = 0; i < 13; i++) {
      let x = ((((i / 13 + A * 0.14) % 1) + 1) % 1) * W,
        b = H * (0.02 + 0.064 * r()),
        y = h - b;
      line(x, h, x, y, "#273232", b * 0.039);
      for (let j = 0; j < 3; j++) {
        let a = T * 0.92 + j * 2.094 + i;
        line(
          x,
          y,
          x + b * 0.46 * cos(a),
          y + b * 0.46 * sin(a),
          "#263338",
          b * 0.024,
        );
      }
    }
    for (let i = 0; i < 900; i++) {
      let x = r() * W,
        y = h + r() * (H - h);
      line(x, y, x + 5 * r(), y - r() * 12, "#101b2455");
    }
    for (let i = 0; i < 1300 * s.wet; i++) {
      let y = ((r() + T * (0.8 + r())) % 1) * H,
        x = r() * W - y * 0.18 + W * 0.09;
      line(x, y, x - 4, y + 17, "#c6e6ff26");
    }
    grad(0, H * 0.33, ["#030b18bb", "#030b1800"]);
    scope(s);
    $("phase").textContent =
      ["Formation", "Intensifying", "Mature", "Weakening", "Dissipation"][
        Math.min(4, Math.floor(T / 12))
      ] +
      "  ·  " +
      (((Math.round((A * 180) / PI) % 360) + 360) % 360) +
      "° orbit";
    $("timecode").textContent =
      "T+ " +
      String(Math.floor(T)).padStart(2, "0") +
      ":" +
      String(Math.floor(T * 60) % 60).padStart(2, "0");
    $("minute").value = T;
    $("spinOut").textContent = Math.round(s.spin * 100) + "%";
    $("wetOut").textContent = Math.round(s.wet * 100) + "%";
    $("run").textContent = playing ? "Pause" : "Play";
  }
  function resize() {
    if (!sky.clientWidth) return;
    let k = Math.min(1.5, 1250 / sky.clientWidth);
    sky.width = sky.clientWidth * k;
    sky.height = sky.clientHeight * k;
    draw();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(sky);
  let frame;
  let visible = true;
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = performance.now();
  });
  visibility.observe(sky);
  function tick(t) {
    if (playing && visible && !document.hidden && t - last >= 40) {
      T = (T + Math.min(1000, t - last) / 2000) % 60;
      last = t;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  $("run").onclick = () => {
    playing = !playing;
    last = performance.now();
    draw();
  };
  $("minute").oninput = () => {
    playing = false;
    T = read("minute");
    draw();
  };
  $("mode").onchange = $("home").onclick = () => {
    kind = $("mode").selectedIndex;
    $("nameplate").textContent = $("mode").value;
    T = 31;
    A = 0;
    $("relief").value = 100;
    $("light").checked = false;
    $("camera").selectedIndex = 0;
    $("wet").value = [30, 95, 53][kind];
    $("spin").value = [100, 45, 160][kind];
    draw();
  };
  for (let id of ["spin", "wet", "camera", "relief", "light"])
    $(id).oninput = draw;
  sky.onpointerdown = (e) => {
    sky.setPointerCapture(e.pointerId);
    dragging = [e.clientX, A];
  };
  sky.onpointermove = (e) => {
    if (dragging) {
      A = dragging[1] + (e.clientX - dragging[0]) * 0.009;
      draw();
    }
  };
  sky.onpointercancel = sky.onpointerup = () => (dragging = null);
  sky.onkeydown = (e) => {
    if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
      e.preventDefault();
      A += e.key === "ArrowLeft" ? -0.15 : 0.15;
      draw();
    }
  };
  $("save").onclick = () => {
    playing = false;
    draw();
    let b = document.createElement("canvas");
    b.width = W;
    b.height = H;
    let d = b.getContext("2d");
    d.drawImage(sky, 0, 0);
    d.font = "bold 18px monospace";
    d.fillStyle = "white";
    d.fillText(
      "KFM / SIMULATION / " +
        $("mode").value +
        " / " +
        $("timecode").textContent,
      15,
      32,
      W - 30,
    );
    let a = document.createElement("a");
    a.href = b.toDataURL();
    a.download = "KFM-Simulation.png";
    a.click();
  };
  $("transfer").onclick = () => {
    playing = false;
    draw();
    let s = state();
    const gates = sampleStorm((x, y, z) => echo(x, y, z, s));
    inspect(
      {
        gates,
        site: "SIM",
        elapsed: 0,
        elevations: Array.from({ length: 15 }, (_, i) => i),
      },
      $("mode").value +
        " · " +
        $("timecode").textContent +
        " · Rotation " +
        read("spin") +
        "% · Rain " +
        read("wet") +
        "%",
    );
  };
  return () => {
    observer.disconnect();
    visibility.disconnect();
    cancelAnimationFrame(frame);
  };
}
