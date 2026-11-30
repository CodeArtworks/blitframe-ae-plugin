// Writes the panel's menu icons (src/icons): the Blitframe triangle, dark for light interfaces and light for dark ones.
import fs from 'node:fs';
import { PNG } from 'pngjs';

function inside(x, y, size) {
  // An outlined triangle like the header mark: outer triangle minus an inner one.
  const s = size;
  const pt = (px, py, ax, ay, bx, by, cx, cy) => {
    const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    const u = ((bx - px) * (cy - py) - (cx - px) * (by - py)) / d;
    const v = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) / d;
    return u >= 0 && v >= 0 && u + v <= 1;
  };
  const outer = pt(x, y, s / 2, s * 0.08, s * 0.04, s * 0.92, s * 0.96, s * 0.92);
  const inner = pt(x, y, s / 2, s * 0.32, s * 0.25, s * 0.78, s * 0.75, s * 0.78);
  return outer && !inner;
}

function icon(file, [r, g, b], size = 23, samples = 4) {
  const png = new PNG({ width: size, height: size });
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < samples; sy++)
        for (let sx = 0; sx < samples; sx++) if (inside(x + (sx + 0.5) / samples, y + (sy + 0.5) / samples, size)) hits++;
      const i = (y * size + x) * 4;
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = Math.round((255 * hits) / (samples * samples));
    }
  }
  fs.writeFileSync(file, PNG.sync.write(png));
}

fs.mkdirSync('src/icons', { recursive: true });
icon('src/icons/panel-dark.png', [40, 40, 40]);
icon('src/icons/panel-light.png', [214, 214, 214]);
console.log('icons written');
