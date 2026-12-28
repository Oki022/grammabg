import { CanvasTexture, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters, RepeatWrapping, SRGBColorSpace } from "three";

type Paint = (pen: CanvasRenderingContext2D, width: number, height: number) => void;

/** Always the same "random" numbers, so that a letter looks the same on every visit. */
const dice = () => {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
};

/** A drawn surface that repeats after so many units. A letter is ten units high. */
const surface = (paint: Paint, [across, up]: [number, number], pixels: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(across * pixels);
  canvas.height = Math.round(up * pixels);
  paint(canvas.getContext("2d")!, canvas.width, canvas.height);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(1 / across, 1 / up);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

/** Bulgarian cross-stitch: red, black and green on linen. */
const embroidery: Paint = (pen, width) => {
  const cells = 12;
  const size = width / cells;
  pen.fillStyle = "#e6dcc6";
  pen.fillRect(0, 0, width, width);
  pen.lineCap = "round";
  for (let x = 0; x < cells; x++) {
    for (let y = 0; y < cells; y++) {
      const far = Math.abs(x - 6) + Math.abs(y - 6);
      const thread = far <= 2 || far === 6 || far === 7 ? "#a80f1c" : far === 4 ? "#1d1a1c" : far >= 11 ? "#14663f" : null;
      pen.strokeStyle = thread ?? "#d6cab0";
      pen.lineWidth = size * (thread ? 0.42 : 0.08);
      const [left, top, edge] = [x * size, y * size, size * 0.2];
      pen.beginPath();
      pen.moveTo(left + edge, top + edge);
      pen.lineTo(left + size - edge, top + size - edge);
      pen.moveTo(left + size - edge, top + edge);
      pen.lineTo(left + edge, top + size - edge);
      pen.stroke();
    }
  }
};

const bricks: Paint = (pen, width, height) => {
  const roll = dice();
  const [rows, columns, gap] = [6, 3, height / 60];
  pen.fillStyle = "#b9ab99";
  pen.fillRect(0, 0, width, height);
  const [long, high] = [width / columns, height / rows];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      pen.fillStyle = `hsl(${11 + roll() * 9} ${48 + roll() * 12}% ${30 + roll() * 12}%)`;
      const left = (column + (row % 2) / 2) * long;
      // The last brick of every second row goes on at the other edge.
      for (const x of [left, left - width]) pen.fillRect(x + gap / 2, row * high + gap / 2, long - gap, high - gap);
    }
  }
};

const apple: Paint = (pen, width, height) => {
  const roll = dice();
  pen.fillStyle = "#8f0d14";
  pen.fillRect(0, 0, width, height);
  const blush = pen.createRadialGradient(width * 0.2, height * 0.42, 0, width * 0.2, height * 0.42, width * 0.42);
  blush.addColorStop(0, "#c9a227");
  blush.addColorStop(0.45, "rgb(190 80 25 / 0.75)");
  blush.addColorStop(1, "rgb(143 13 20 / 0)");
  pen.fillStyle = blush;
  pen.fillRect(0, 0, width, height);
  for (let i = 0; i < 900; i++) {
    pen.fillStyle = `rgb(240 205 140 / ${0.15 + roll() * 0.4})`;
    pen.beginPath();
    pen.arc(roll() * width, roll() * height, width * (0.0008 + roll() * 0.0016), 0, 7);
    pen.fill();
  }
};

const leaf: Paint = (pen, width, height) => {
  pen.fillStyle = "#2f6b1c";
  pen.fillRect(0, 0, width, height);
  pen.lineCap = "round";
  const middle = width * 0.464;
  const vein = (points: [number, number, number, number, number, number], thickness: number, color: string) => {
    pen.strokeStyle = color;
    pen.lineWidth = width * thickness;
    pen.beginPath();
    pen.moveTo(points[0], points[1]);
    pen.quadraticCurveTo(points[2], points[3], points[4], points[5]);
    pen.stroke();
  };
  for (let y = -0.1; y < 1.5; y += 0.085) {
    for (const side of [-1, 1]) {
      const [from, to] = [y * height, (y - 0.3) * height];
      vein([middle, from, middle + side * width * 0.3, from - height * 0.08, middle + side * width * 0.56, to], 0.0075, "#8dbb4a");
      vein([middle, from + height * 0.042, middle + side * width * 0.3, from - height * 0.038, middle + side * width * 0.56, to + height * 0.042], 0.0025, "#5f9632");
    }
  }
  vein([middle, 0, middle, height / 2, middle, height], 0.018, "#a5cc62");
};

/** Every letter is made of what its word means: Bulgaria is embroidered, the house is brick, then an apple, a leaf and a brass key. */
const LOOKS: Record<string, () => MeshPhysicalMaterialParameters> = {
  Ъ: () => {
    const map = surface(embroidery, [3, 3], 130);
    return { map, bumpMap: map, bumpScale: -1.5, roughness: 0.9 };
  },
  Щ: () => {
    const map = surface(bricks, [5.1, 4.2], 120);
    return { map, bumpMap: map, bumpScale: -3, roughness: 0.92 };
  },
  Я: () => ({ map: surface(apple, [14, 14], 73), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }),
  Ж: () => {
    const map = surface(leaf, [14, 14], 73);
    return { map, bumpMap: map, bumpScale: 2, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.35 };
  },
  Ю: () => ({ color: 0xc9963a, roughness: 0.22, metalness: 1 }),
};

export const createLook = (letter: string) => new MeshPhysicalMaterial(LOOKS[letter]());

export const disposeLook = (material: MeshPhysicalMaterial) => {
  material.map?.dispose();
  material.dispose();
};
