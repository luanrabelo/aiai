// Pontos de ocorrência lidos da imagem do mapa oficial do SALVE.
// A API pública não informa coordenadas, mas os mapas de aves do CEMAVE/ICMBio seguem um
// padrão: coordenadas geográficas, registros em círculos vermelhos (cinza, os históricos) e a
// zona econômica exclusiva em azul. A mancha azul dá a posição e a escala; as cores, os pontos.
// Mapas fora do padrão (os de 2017 e o modelo de 2026, em outra projeção) são recusados (null) em vez de adivinhados.

const EAST = -26.03, NORTH = 7.035, SPAN = 42.84; // extremos da zona azul, em graus; conferidos contra as divisas estaduais
const near = (r, g, b, c) => Math.abs(r - c[0]) < 9 && Math.abs(g - c[1]) < 9 && Math.abs(b - c[2]) < 9;
const BLUE = [166, 206, 227], GRAY = [167, 177, 179];
const isRed = (r, g, b) => r > 170 && g < 88 && b < 88; // o tom varia sob a área de distribuição translúcida
const disc = (r) => { const out = []; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + 1) out.push([x, y]); return out; };

/** Pixels -> { records: [[lon, lat]], historic: [[lon, lat]] }, ou null se o mapa não segue o padrão. */
export function readPoints({ data, width, height }) {
  const blueAt = (x, y) => { const i = (y * width + x) * 4; return near(data[i], data[i + 1], data[i + 2], BLUE); };
  const rowHasBlue = (y) => { let n = 0; for (let x = 0; x < width; x++) if (blueAt(x, y) && ++n > 3) return true; return false; };
  let top = 0, bottom = height - 1;
  while (top < height && !rowHasBlue(top)) top++;
  while (bottom > top && !rowHasBlue(bottom)) bottom--;
  const tall = bottom - top;
  if (tall < height * 0.5) return null;
  const limit = top + Math.floor(tall * 0.3);
  const columnHasBlue = (x) => { let n = 0; for (let y = top; y < limit; y++) if (blueAt(x, y) && ++n > 3) return true; return false; };
  let left = 0, right = width - 1;
  while (left < width && !columnHasBlue(left)) left++;
  while (right > left && !columnHasBlue(right)) right--;
  if (Math.abs((right - left) / tall - 0.597) > 0.006) return null;
  const scale = tall / SPAN; // pixels por grau

  // Metade da resolução basta: um pixel ainda vale menos de 5 km.
  const step = scale / 24.4, w = Math.floor(width / step), h = Math.floor(height / step);
  const RED_ON = 1, GRAY_ON = 2, INK = 3, kind = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.floor(y * step) * width + Math.floor(x * step)) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    kind[y * w + x] = isRed(r, g, b) ? RED_ON : near(r, g, b, GRAY) ? GRAY_ON : Math.min(r, g, b) < 120 && Math.max(g, b) < 150 ? INK : 0;
  }
  const inner = disc(5), cover = disc(6);
  const collect = (color) => {
    const other = color === RED_ON ? GRAY_ON : RED_ON, state = new Uint8Array(w * h), centers = [];
    // 1 = centro possível (o círculo não invade o fundo); 2 = círculo inteiro visível
    for (let y = 6; y < h - 6; y++) for (let x = 6; x < w - 6; x++) {
      const at = y * w + x;
      if (!kind[at]) continue;
      let whole = true, fits = true;
      for (const [dx, dy] of inner) { const k = kind[at + dy * w + dx]; if (!k) { fits = false; break; } if (k !== color) whole = false; }
      if (fits) state[at] = whole ? 2 : 1;
    }
    const left = new Uint8Array(w * h);
    for (let i = 0; i < left.length; i++) left[i] = kind[i] === color ? 1 : 0;
    const take = (x, y) => { centers.push([x, y]); const cx = Math.round(x), cy = Math.round(y); for (const [dx, dy] of cover) left[(cy + dy) * w + cx + dx] = 0; };
    // Primeiro os círculos inteiros: o centro é a média dos pixels vizinhos que servem.
    for (let i = 0; i < state.length; i++) if (state[i] === 2) {
      const stack = [i]; let n = 0, sx = 0, sy = 0;
      state[i] = 1;
      while (stack.length) {
        const at = stack.pop(), x = at % w, y = (at - x) / w;
        n++; sx += x; sy += y;
        for (const next of [at - 1, at + 1, at - w, at + w]) if (state[next] === 2) { state[next] = 1; stack.push(next); }
      }
      take(sx / n, sy / n);
    }
    // Depois os parcialmente cobertos: o centro que explica mais do que sobrou.
    for (let i = 0; i < left.length; i++) if (left[i]) {
      const x = i % w, y = (i - x) / w;
      let best = 7, found = null;
      for (const [dx, dy] of cover) {
        const at = i + dy * w + dx;
        if (!state[at]) continue;
        let n = 0;
        for (const [ex, ey] of inner) n += left[at + ey * w + ex];
        if (n > best) { best = n; found = [x + dx, y + dy]; }
      }
      if (found) take(...found); else left[i] = 0;
    }
    return centers.map(([x, y]) => [EAST - (right - x * step) / scale, NORTH - (y * step - top) / scale])
      .filter(([lon]) => lon > -74.3); // a oeste disso só há a legenda
  };
  return { records: collect(RED_ON), historic: collect(GRAY_ON) };
}

/** Baixa a imagem (o SALVE permite a leitura) e extrai os pontos. */
export async function pointsFrom(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`SALVE respondeu ${res.status}`);
  const bitmap = await createImageBitmap(await res.blob());
  if (bitmap.width < 1500) return null; // resolução baixa demais para separar os pontos
  const canvas = Object.assign(document.createElement("canvas"), { width: bitmap.width, height: bitmap.height });
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.drawImage(bitmap, 0, 0);
  bitmap.close();
  return readPoints(c.getImageData(0, 0, canvas.width, canvas.height));
}
