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

/** Işıklı sunucu kabini ön yüzü (0 sunucu, 1 ağ, 2 depolama, 3 sunucu). */
export function rackFront(variant: number): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const units = variant === 2 ? 9 : 19;
  const pitch = (FH - 60) / units;
  const leds = (g: CanvasRenderingContext2D) => {
    const rnd = seeded(31 + variant);
    for (let i = 0; i < units; i++) {
      const y = 30 + i * pitch;
      if (variant === 1) {
        for (let k = 0; k < 12; k++) {
          g.fillStyle = rnd() > 0.75 ? '#ffb020' : '#35e27a';
          g.fillRect(44 + k * 20, y + pitch * 0.62, 7, 5);
        }
      } else {
        g.fillStyle = rnd() > 0.9 ? '#ffb020' : '#35e27a';
        g.fillRect(262, y + pitch * 0.4, 9, 6);
        g.fillStyle = '#3aa0ff';
        g.fillRect(244, y + pitch * 0.4, 9, 6);
      }
    }
  };
  const map = make(FW, FH, (g) => {
    g.fillStyle = '#15181b';
    g.fillRect(0, 0, FW, FH);
    for (let i = 0; i < units; i++) {
      const y = 30 + i * pitch;
      g.fillStyle = i % 5 === 4 ? '#23282d' : '#31383e';
      g.fillRect(30, y + 2, FW - 60, pitch - 4);
      g.fillStyle = '#111417';
      if (variant === 2) for (let k = 0; k < 10; k++) g.fillRect(40 + k * 20, y + 8, 15, pitch - 18);
      else if (variant === 1) for (let k = 0; k < 12; k++) g.fillRect(41 + k * 20, y + 7, 14, pitch * 0.4);
      else for (let k = 0; k < 24; k++) g.fillRect(40 + k * 8, y + 9, 4, pitch - 18);
    }
    leds(g);
  });
  const emissive = make(FW, FH, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, FW, FH);
    leds(g);
  });
  return { map, emissive };
}

/** Koli yüzü: karton, bant ve etiket. */
export const cartonTexture = () =>
  make(256, 256, (g, w, h) => {
    g.fillStyle = '#c69c6a';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 2500, 0.04);
    g.strokeStyle = '#95703f';
    g.lineWidth = 6;
    g.strokeRect(0, 0, w, h);
    g.fillStyle = '#ddc08f';
    g.fillRect(0, h / 2 - 14, w, 28);
    g.fillStyle = '#f4f4f0';
    g.fillRect(150, 160, 76, 56);
    g.fillStyle = '#333';
    for (let i = 0; i < 9; i++) g.fillRect(158 + i * 7, 168, i % 3 ? 2 : 4, 26);
  });

const BINDERS = [
  ['#20456e', '#2d5f94', '#1d3a5a'],
  ['#3a3d40', '#54595d', '#2b2d30'],
  ['#7a2a2a', '#20456e', '#3f6a4a'],
  ['#b99f70', '#a98d5c', '#c9b184'],
];

/** Raf gözünü dolduran klasör sırtları. */
export const binderTexture = (variant: number) =>
  make(512, 192, (g, w, h) => {
    const rnd = seeded(91 + variant);
    const n = 14;
    const bw = w / n;
    for (let i = 0; i < n; i++) {
      const c = BINDERS[variant % BINDERS.length];
      g.fillStyle = c[Math.floor(rnd() * c.length)];
      g.fillRect(i * bw, 0, bw, h);
      g.fillStyle = 'rgba(0,0,0,.5)';
      g.fillRect(i * bw, 0, 3, h);
      g.fillStyle = '#efece2';
      g.fillRect(i * bw + 8, 34, bw - 14, 72);
      g.fillStyle = '#777';
      for (let k = 0; k < 3; k++) g.fillRect(i * bw + 12, 46 + k * 16, (bw - 24) * (0.5 + rnd() * 0.5), 4);
      g.beginPath();
      g.arc(i * bw + bw / 2 + 1, 146, 8, 0, Math.PI * 2);
      g.fillStyle = '#d9dcde';
      g.fill();
    }
  });
