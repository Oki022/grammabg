import Matter from "matter-js";

const { Bodies, Body, Composite, Constraint, Engine, Sleeping } = Matter;

const STEP = 1000 / 60;
const WALL = 200;
/** The words fall one after the other. */
const DROP_EVERY = 90;

export interface Pile {
  /** Takes a word out. The others fall into its place. */
  remove: (id: string) => void;
  /** The last press moved a word, so it was not a click. */
  wasThrown: () => boolean;
  /** A small jump, for a wrong answer. */
  hop: (id: string) => void;
  dispose: () => void;
}

/**
 * Lets the words of a box fall and pile up. The words stay ordinary buttons; only their places come from here.
 * They always turn back towards upright, so that every word can be read. A mouse can drag and throw them.
 */
export const createPile = (box: HTMLElement, words: Map<string, HTMLElement>): Pile => {
  const engine = Engine.create({ enableSleeping: true, gravity: { x: 0, y: 1, scale: 0.0016 } });
  const bodies = new Map<string, { body: Matter.Body; element: HTMLElement }>();
  let width = box.clientWidth;
  let height = box.clientHeight;

  const still = { isStatic: true, friction: 0.6 };
  const floor = Bodies.rectangle(width / 2, height + WALL / 2, 5000, WALL, still);
  const left = Bodies.rectangle(-WALL / 2, 0, WALL, 6000, still);
  const right = Bodies.rectangle(width + WALL / 2, 0, WALL, 6000, still);
  Composite.add(engine.world, [floor, left, right]);

  const timers: number[] = [];
  const waiting = new Set(words.keys());
  [...words].forEach(([id, element], index) => {
    const w = element.offsetWidth;
    const h = element.offsetHeight;
    const x = w / 2 + Math.random() * Math.max(1, width - w);
    const body = Bodies.rectangle(x, -h, w, h, {
      chamfer: { radius: Math.min(10, h / 2 - 1) }, restitution: 0.25, friction: 0.5, frictionAir: 0.012, density: 0.001,
      angle: (Math.random() - 0.5) * 0.5,
    });
    timers.push(window.setTimeout(() => {
      if (!waiting.delete(id)) return;
      Composite.add(engine.world, body);
      bodies.set(id, { body, element });
    }, index * DROP_EVERY));
  });

  const wake = () => { for (const { body } of bodies.values()) Sleeping.set(body, false); };

  const resize = new ResizeObserver(() => {
    if (box.clientWidth === width && box.clientHeight === height) return;
    width = box.clientWidth;
    height = box.clientHeight;
    Body.setPosition(floor, { x: width / 2, y: height + WALL / 2 });
    Body.setPosition(right, { x: width + WALL / 2, y: 0 });
    wake();
  });
  resize.observe(box);

  // Dragging is for the mouse only: on a phone the finger has to scroll the page.
  let held: { link: Matter.Constraint; from: { x: number; y: number } } | null = null;
  let thrown = false;
  const place = (event: PointerEvent) => {
    const rect = box.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const grab = (event: PointerEvent) => {
    thrown = false;
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    for (const { body, element } of bodies.values()) {
      if (!element.contains(event.target as Node)) continue;
      const point = place(event);
      Sleeping.set(body, false);
      const link = Constraint.create({ pointA: point, bodyB: body, pointB: { x: point.x - body.position.x, y: point.y - body.position.y }, length: 0, stiffness: 0.12, damping: 0.1 });
      Composite.add(engine.world, link);
      held = { link, from: point };
    }
  };
  const drag = (event: PointerEvent) => {
    if (!held) return;
    const point = place(event);
    held.link.pointA = { x: Math.min(width, Math.max(0, point.x)), y: Math.min(height, point.y) };
    if (Math.hypot(point.x - held.from.x, point.y - held.from.y) > 6) thrown = true;
  };
  const drop = () => {
    if (!held) return;
    Composite.remove(engine.world, held.link);
    held = null;
  };
  box.addEventListener("pointerdown", grab);
  window.addEventListener("pointermove", drag);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", drop);

  let frame = 0;
  let last = performance.now();
  let owed = 0;
  let onScreen = true;
  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; });
  seen.observe(box);
  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    owed = Math.min(owed + now - last, STEP * 3);
    last = now;
    if (!onScreen) return;
    while (owed >= STEP) {
      owed -= STEP;
      for (const { body } of bodies.values()) {
        if (!body.isSleeping) Body.setAngularVelocity(body, body.angularVelocity * 0.92 - body.angle * 0.012);
      }
      Engine.update(engine, STEP);
    }
    for (const { body, element } of bodies.values()) {
      element.style.transform = `translate(${body.position.x}px, ${body.position.y}px) translate(-50%, -50%) rotate(${body.angle}rad)`;
      element.style.opacity = "1";
    }
  };
  frame = requestAnimationFrame(tick);

  return {
    wasThrown: () => thrown,
    remove: (id) => {
      waiting.delete(id);
      const entry = bodies.get(id);
      if (!entry) return;
      bodies.delete(id);
      Composite.remove(engine.world, entry.body);
      wake();
    },
    hop: (id) => {
      const body = bodies.get(id)?.body;
      if (!body) return;
      Sleeping.set(body, false);
      Body.setVelocity(body, { x: (Math.random() - 0.5) * 4, y: -7 });
    },
    dispose: () => {
      cancelAnimationFrame(frame);
      timers.forEach(clearTimeout);
      resize.disconnect();
      seen.disconnect();
      box.removeEventListener("pointerdown", grab);
      window.removeEventListener("pointermove", drag);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", drop);
      Composite.clear(engine.world, false);
      Engine.clear(engine);
    },
  };
};
