import * as THREE from 'three';

/** Sahne dokuları: dış dosya kullanmadan tuvalde çizilir (çevrimdışı ve Electron ile uyumlu). */

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function make(w: number, h: number, draw: Draw, color = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Tekrarlanabilir gürültü (her çizimde aynı görünüm). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number): void {
  const rnd = seeded(7);
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    const r = 1 + rnd() * 2;
    g.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

/** 600×600 mm yükseltilmiş döşeme karosu (doku 2×2 karo = 1.2 m). */
export const raisedFloorTexture = () =>
  make(512, 512, (g, w, h) => {
    g.fillStyle = '#98a0a7';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, 0.05);
    g.strokeStyle = '#6d747c';
    g.lineWidth = 4;
    for (const o of [0, 256]) g.strokeRect(o, o === 0 ? 0 : 0, 256, 512);
    for (const o of [0, 256]) g.strokeRect(0, o, 512, 256);
  });

/** Endüstriyel epoksi zemin. */
export const epoxyTexture = () =>
  make(512, 512, (g, w, h) => {
    g.fillStyle = '#76828a';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 14000, 0.045);
  });

export const concreteTexture = () =>
  make(512, 512, (g, w, h) => {
    g.fillStyle = '#5c6167';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, 0.05);
  });

const FW = 320;
const FH = 840;

function louver(g: CanvasRenderingContext2D, y: number, rows: number): void {
  for (let i = 0; i < rows; i++) {
    g.fillStyle = '#4b5156';
    g.fillRect(70, y + i * 12, FW - 140, 5);
    g.fillStyle = '#eef0ee';
    g.fillRect(70, y + i * 12 + 5, FW - 140, 2);
  }
}

function danger(g: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  g.beginPath();
  g.moveTo(x, y - s);
  g.lineTo(x + s, y + s * 0.75);
  g.lineTo(x - s, y + s * 0.75);
  g.closePath();
  g.fillStyle = '#f7c600';
  g.fill();
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.strokeStyle = '#111';
  g.stroke();
  g.beginPath();
  g.moveTo(x + 5, y - s * 0.5);
  g.lineTo(x - 8, y + 5);
  g.lineTo(x + 1, y + 5);
  g.lineTo(x - 4, y + s * 0.6);
  g.lineTo(x + 9, y - 3);
  g.lineTo(x, y - 3);
  g.closePath();
  g.fillStyle = '#111';
  g.fill();
}

const LAMPS: [number, string][] = [
  [100, '#ff3b30'],
  [140, '#ffcc00'],
  [180, '#34e06a'],
  [220, '#e8f1ff'],
];

/** Işık veren parçalar: hem yüzeye hem ışıma dokusuna çizilir. */
function glow(g: CanvasRenderingContext2D, variant: number): void {
  const dot = (x: number, y: number, c: string, r = 9) => {
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = c;
    g.fill();
  };
  if (variant === 0) {
    for (const [x, c] of LAMPS.slice(0, 3)) dot(x + 20, 235, c);
    g.fillStyle = '#7fe3c4';
    g.fillRect(118, 118, 84, 54);
  } else if (variant === 1) {
    g.fillStyle = '#1668b8';
    g.fillRect(82, 130, 156, 104);
    g.fillStyle = '#9fd8ff';
    g.fillRect(82, 130, 156, 14);
    g.fillStyle = '#5ee08a';
    for (let i = 0; i < 6; i++) g.fillRect(94 + i * 23, 216 - 12 - ((i * 7) % 5) * 9, 13, 12 + ((i * 7) % 5) * 9);
    for (const [x, c] of LAMPS) dot(x, 282, c, 8);
  } else if (variant === 2) {
    for (let i = 0; i < 5; i++) dot(250, 92 + i * 128, i === 3 ? '#ffcc00' : '#34e06a', 7);
  }
}

/** Pano ön yüzü (0 ana giriş, 1 PLC/HMI, 2 çekmeceli MCC, 3 düz kapı). */
export function cabinetFront(variant: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const map = make(FW, FH, (g) => {
    g.fillStyle = '#d3d6d2';
    g.fillRect(0, 0, FW, FH);
    // kapı derzi: koyu çizgi + ışık alan kenar
    const seam = (x: number, y: number, w: number, h: number) => {
      g.strokeStyle = '#6e7478';
      g.lineWidth = 4;
      g.strokeRect(x, y, w, h);
      g.strokeStyle = '#f2f4f1';
      g.lineWidth = 2;
      g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    };
    if (variant === 2) {
      for (let i = 0; i < 6; i++) {
        seam(12, 16 + i * 128, FW - 24, 122);
        g.fillStyle = '#2f3438';
        g.fillRect(40, 66 + i * 128, 70, 34);
        g.fillStyle = '#c8102e';
        g.fillRect(68, 60 + i * 128, 12, 46);
        g.fillStyle = '#ffffff';
        g.fillRect(130, 40 + i * 128, 90, 16);
        g.fillStyle = '#666';
        g.fillRect(136, 46 + i * 128, 62, 4);
      }
    } else {
      seam(12, 16, FW - 24, FH - 32);
      louver(g, FH - 150, 7);
      // isim etiketi
      g.fillStyle = '#ffffff';
      g.fillRect(100, 44, 120, 26);
      g.fillStyle = '#222';
      g.font = 'bold 18px sans-serif';
      g.textAlign = 'center';
      g.fillText(['ANA DAĞITIM', 'PLC / SCADA', '', 'KUMANDA'][variant], 160, 63, 112);
      if (variant === 0) {
        g.fillStyle = '#23282c';
        g.fillRect(106, 106, 108, 78);
        g.fillStyle = '#2b3034';
        g.fillRect(110, 300, 100, 120);
        g.fillStyle = '#c8102e';
        g.fillRect(148, 322, 24, 76);
      } else if (variant === 1) {
        g.fillStyle = '#1d2226';
        g.fillRect(70, 118, 180, 128);
        g.beginPath();
        g.arc(160, 350, 24, 0, Math.PI * 2);
        g.fillStyle = '#f7c600';
        g.fill();
        g.beginPath();
        g.arc(160, 350, 16, 0, Math.PI * 2);
        g.fillStyle = '#c8102e';
        g.fill();
      } else {
        louver(g, 110, 7);
      }
      danger(g, 160, 520, 32);
    }
    glow(g, variant);
  });
  const emissive = make(FW, FH, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, FW, FH);
    glow(g, variant);
  });
  return { map, emissive };
}

/** Yazılı levha. */
export const signTexture = (lines: string[], bg: string, fg: string) =>
  make(512, 192, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 8;
    g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = lines.length > 1 ? 58 : 84;
    g.font = `bold ${size}px sans-serif`;
    lines.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15, w - 50));
  });
