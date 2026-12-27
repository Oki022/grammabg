import {
  type BufferGeometry, DirectionalLight, ExtrudeGeometry, Group, Mesh, type MeshPhysicalMaterial, NeutralToneMapping, Path,
  PerspectiveCamera, PMREMGenerator, Scene, Shape, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { createLook, disposeLook } from "./letterLooks";

/** The letters are drawn here, ten units high, because the fonts of the page cannot be used in three dimensions. */
const outline = (points: [number, number][]) => {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  return shape;
};

const { PI } = Math;

const SHAPES: Record<string, () => Shape[]> = {
  Ъ: () => {
    const shape = outline([[2.3, 0], [2.3, 7.8], [0, 7.8], [0, 10], [4.7, 10], [4.7, 6.2], [6.9, 6.2]]);
    shape.absarc(6.9, 3.1, 3.1, PI / 2, -PI / 2, true);
    const hole = new Path().moveTo(4.7, 2.1).lineTo(6.9, 2.1) as Path;
    hole.absarc(6.9, 3.1, 1, -PI / 2, PI / 2, false);
    hole.lineTo(4.7, 4.1);
    shape.holes.push(hole);
    return [shape];
  },
  Я: () => {
    const shape = outline([[6.6, 0], [9, 0], [9, 10], [3.5, 10]]);
    shape.absarc(3.5, 6.7, 3.3, PI / 2, (PI * 255) / 180, false);
    [[0.1, 0], [2.9, 0], [5.2, 3.4], [6.6, 3.4]].forEach(([x, y]) => shape.lineTo(x, y));
    const hole = new Path().moveTo(6.6, 5.6).lineTo(6.6, 7.8).lineTo(3.6, 7.8) as Path;
    hole.absarc(3.6, 6.7, 1.1, PI / 2, (PI * 3) / 2, false);
    shape.holes.push(hole);
    return [shape];
  },
  Щ: () => [outline([
    [0, 10], [0, 0], [10.2, 0], [10.2, -2.2], [12.4, -2.2], [12.4, 2.2], [10.7, 2.2], [10.7, 10],
    [8.4, 10], [8.4, 2.2], [6.5, 2.2], [6.5, 10], [4.2, 10], [4.2, 2.2], [2.3, 2.2], [2.3, 10],
  ])],
  Ж: () => [outline([
    [5.35, 10], [5.35, 6.1], [3, 10], [0.2, 10], [3.3, 5.1], [0, 0], [2.9, 0], [5.35, 4.1], [5.35, 0],
    [7.65, 0], [7.65, 4.1], [10.1, 0], [13, 0], [9.7, 5.1], [12.8, 10], [10, 10], [7.65, 6.1], [7.65, 10],
  ])],
  Ю: () => {
    const ring = new Shape();
    ring.absellipse(8.7, 5, 4.7, 5.1, 0, PI * 2, false, 0);
    ring.holes.push(new Path().absellipse(8.7, 5, 2.3, 2.85, 0, PI * 2, true, 0) as Path);
    return [outline([[0, 0], [2.4, 0], [2.4, 3.9], [5, 3.9], [5, 6.1], [2.4, 6.1], [2.4, 10], [0, 10]]), ring];
  },
};

const solid = (letter: string): BufferGeometry => {
  const geometry = toCreasedNormals(
    new ExtrudeGeometry(SHAPES[letter](), { depth: 2.4, bevelThickness: 0.35, bevelSize: 0.3, bevelOffset: -0.3, bevelSegments: 6, curveSegments: 32 }),
    PI / 5,
  );
  geometry.center();
  // The wide letters are made a little smaller, so that all of them turn inside the same circle.
  geometry.computeBoundingSphere();
  const scale = Math.min(1, 7 / geometry.boundingSphere!.radius);
  return geometry.scale(scale, scale, scale);
};

/** A value that follows its goal like something on a spring. */
const spring = (stiffness: number, damping: number) => {
  const own = { at: 0, to: 0, speed: 0, step: (time: number) => {
    own.speed += ((own.to - own.at) * stiffness - own.speed * damping) * time;
    own.at += own.speed * time;
    return Math.abs(own.speed) + Math.abs(own.to - own.at) > 0.0015;
  } };
  return own;
};

export interface LetterScene {
  /** Throws the letter up, and it comes down as the given one. */
  show: (letter: string) => void;
  dispose: () => void;
}

/** A solid letter that looks at the mouse and turns with the page. It is drawn only while something moves. */
export const createLetterScene = (canvas: HTMLCanvasElement, shadow: HTMLElement, first: string): LetterScene => {
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.toneMapping = NeutralToneMapping;
  // Drawn at twice the size on every screen, which keeps the edges smooth.
  renderer.setPixelRatio(2);

  const scene = new Scene();
  const light = new PMREMGenerator(renderer);
  const room = light.fromScene(new RoomEnvironment(), 0.04);
  light.dispose();
  scene.environment = room.texture;
  scene.environmentIntensity = 0.55;
  const lamp = new DirectionalLight(0xffffff, 2.4);
  lamp.position.set(-7, 8, 12);
  scene.add(lamp);

  const camera = new PerspectiveCamera(26, 1, 1, 100);
  camera.position.z = 32;
  const made = new Map<string, BufferGeometry>();
  const geometryOf = (letter: string) => made.get(letter) ?? made.set(letter, solid(letter)).get(letter)!;
  const looks = new Map<string, MeshPhysicalMaterial>();
  const lookOf = (letter: string) => looks.get(letter) ?? looks.set(letter, createLook(letter)).get(letter)!;
  const mesh = new Mesh(geometryOf(first), lookOf(first));
  const become = (letter: string) => {
    mesh.geometry = geometryOf(letter);
    mesh.material = lookOf(letter);
  };
  const holder = new Group().add(mesh);
  scene.add(holder);

  const tiltX = spring(70, 9);
  const tiltY = spring(70, 9);
  const spin = spring(38, 9.5);
  const jump = spring(120, 11);
  const mouse = { x: 0, y: 0, known: false };
  let next = first;
  let raf = 0;
  let last = 0;
  let visible = false;

  const draw = () => {
    holder.rotation.set(tiltX.at, tiltY.at + spin.at, -tiltY.at * 0.06);
    holder.position.y = jump.at;
    renderer.render(scene, camera);
    const height = Math.max(0, jump.at);
    shadow.style.transform = `scaleX(${1 - height * 0.09})`;
    shadow.style.opacity = String(1 - height * 0.16);
  };

  const aim = () => {
    const box = canvas.getBoundingClientRect();
    const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    const reach = (distance: number, size: number) => Math.tanh((distance / size) * 1.6);
    // The page itself turns the letter too, so it also moves while the visitor only scrolls.
    const scrolled = (middle.y / window.innerHeight - 0.5) * 0.7;
    tiltY.to = (mouse.known ? reach(mouse.x - middle.x, window.innerWidth) * 0.85 : -0.45) + scrolled;
    tiltX.to = mouse.known ? reach(mouse.y - middle.y, window.innerHeight) * 0.45 : 0.12;
  };

  const step = (now: number) => {
    const time = Math.min(1 / 30, (now - last) / 1000);
    last = now;
    aim();
    const moving = [tiltX, tiltY, spin, jump].map((part) => part.step(time)).some(Boolean);
    // The letter changes while only its edge is seen.
    if (mesh.geometry !== geometryOf(next) && spin.to - spin.at < PI * 1.5) become(next);
    draw();
    raf = moving && visible ? requestAnimationFrame(step) : 0;
  };
  const wake = () => {
    if (raf || !visible || calm) return;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };
  const onMouse = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    Object.assign(mouse, { x: event.clientX, y: event.clientY, known: true });
    wake();
  };

  if (calm) [tiltY.at, tiltX.at] = [-0.45, 0.12];
  else tiltY.at = -2.4;
  const sizes = new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.updateProjectionMatrix();
    draw();
  });
  sizes.observe(canvas);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  seen.observe(canvas);
  window.addEventListener("pointermove", onMouse, { passive: true });
  window.addEventListener("scroll", wake, { passive: true });

  return {
    show: (letter) => {
      next = letter;
      if (calm) {
        become(letter);
        draw();
        return;
      }
      spin.to += PI * 2;
      jump.speed = 34;
      wake();
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMouse);
      window.removeEventListener("scroll", wake);
      made.forEach((geometry) => geometry.dispose());
      looks.forEach(disposeLook);
      room.dispose();
      renderer.dispose();
    },
  };
};
