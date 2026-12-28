/** A sheet of paper in pixels, and the height one page adds to the pile. */
const SHEET = { width: 118, depth: 166, step: 1.28 };
/** How far the visitor looks down on the pile. */
const PITCH = 0.5;
const YAW = -0.62;
/** A sheet begins to fall from this height. */
const FALL = 34;

/** Every sheet lies a little differently, and always the same way. */
const loose = (i: number, seed: number) => (Math.abs(Math.sin(i * 12.9898 + seed) * 43758.5453) % 1) - 0.5;

export interface PaperStack {
  /** Lets pages fall on the pile or takes them away. */
  setPages: (pages: number) => void;
  dispose: () => void;
}

/** A pile of paper on a canvas. The pages up to the limit of the free plan are green at the edge. */
export const createPaperStack = (canvas: HTMLCanvasElement, limit: number): PaperStack => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const context = canvas.getContext("2d")!;
  let goal = 0;
  let count = 0;
  let speed = 0;
  let yaw = 0;
  let turn = 0;
  let visible = false;
  let raf = 0;
  let last = 0;

  const draw = () => {
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== width * ratio || canvas.height !== height * ratio) [canvas.width, canvas.height] = [width * ratio, height * ratio];
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineJoin = "round";
    const angle = YAW + yaw;
    const place = (x: number, z: number, up: number): [number, number] => [
      width / 2 + x * Math.cos(angle) - z * Math.sin(angle),
      height - 74 + (x * Math.sin(angle) + z * Math.cos(angle)) * Math.sin(PITCH) - up * Math.cos(PITCH),
    ];
    const path = (points: [number, number][]) => {
      context.beginPath();
      points.forEach(([x, y], i) => (i ? context.lineTo(x, y) : context.moveTo(x, y)));
    };
    const [w, d] = [SHEET.width / 2, SHEET.depth / 2];

    context.save();
    context.filter = "blur(9px)";
    context.fillStyle = "rgb(4 40 24 / 0.22)";
    path([place(-w - 6, -d - 4, -5), place(w + 6, -d - 4, -5), place(w + 6, d + 6, -5), place(-w - 6, d + 6, -5)]);
    context.fill();
    context.restore();

    const sheets = Math.ceil(count);
    for (let i = 0; i < sheets; i++) {
      const landed = Math.min(1, count - i);
      // While pages are added quickly, the upper ones have not settled yet.
      const flutter = Math.min(1.6, Math.max(0, speed) / 60) * Math.max(0, 1 - (count - i) / 9) ** 2 * 14;
      const up = i * SHEET.step + (1 - landed) ** 2 * FALL + flutter;
      const [dx, dz] = [loose(i, 1) * 3.4, loose(i, 7) * 3.4];
      const at = (x: number, z: number) => place(x + dx, z + dz, up);
      const free = i < limit;
      context.globalAlpha = Math.min(1, landed * 2);
      path([at(-w, -d), at(w, -d), at(w, d), at(-w, d)]);
      context.closePath();
      context.fillStyle = "#fff";
      context.fill();
      context.strokeStyle = free ? "#1f9a61" : "#a9b8b0";
      context.lineWidth = free ? 1.1 : 0.8;
      context.stroke();
      if (i !== sheets - 1) continue;
      for (let row = 0; row < 8; row++) {
        const z = -d + 24 + row * 16;
        context.strokeStyle = row === 0 ? "#1d4f91" : row === 3 ? "#1f9a61" : "#cfd9d3";
        context.lineWidth = row === 0 ? 3.4 : 2.4;
        path([at(-w + 14, z), at(row === 0 ? -8 : row === 3 ? 6 : row === 7 ? 12 : w - 14, z)]);
        context.stroke();
      }
    }
    context.globalAlpha = 1;
  };

  const step = (now: number) => {
    const time = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    speed = (goal - count) * 7;
    // The last page of a move also needs a moment to come down.
    if (Math.abs(speed) < 2.2) speed = Math.sign(goal - count) * 2.2;
    count = Math.abs(goal - count) <= Math.abs(speed * time) ? goal : count + speed * time;
    yaw += (turn - yaw) * (1 - Math.exp(-time * 7));
    if (count === goal) speed = 0;
    draw();
    raf = visible && (count !== goal || Math.abs(turn - yaw) > 0.002) ? requestAnimationFrame(step) : 0;
  };
  const wake = () => {
    if (raf || !visible || calm) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };
  const onMouse = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || !visible) return;
    const box = canvas.getBoundingClientRect();
    turn = Math.tanh(((event.clientX - box.left - box.width / 2) / window.innerWidth) * 1.6) * 0.42;
    wake();
  };

  const sizes = new ResizeObserver(draw);
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }, { threshold: 0.35 });
  seen.observe(canvas);
  window.addEventListener("pointermove", onMouse, { passive: true });

  return {
    setPages: (pages) => {
      goal = pages;
      if (calm) {
        count = pages;
        draw();
      } else wake();
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMouse);
    },
  };
};
