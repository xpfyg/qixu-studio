import * as THREE from 'three';

export type FlowerCategory = 'main' | 'branch' | 'leaf';

export interface FlowerSpecies {
  id: string;
  name: string;
  category: FlowerCategory;
  categoryLabel: string;
  /** Default height extending above vase mouth, as multiple of VESSEL_HEIGHT */
  outHeightRatio: number;
  /** Maximum lateral curve arch, as multiple of VESSEL_HEIGHT */
  archRatio: number;
  /** Default tilt angle range in degrees */
  minTiltDeg: number;
  maxTiltDeg: number;
  /** Two representative palette dots [bloom/berry, stem/leaf] */
  colors: [string, string];
  /** Crisp 48x48 botanical silhouette SVG for the palette card */
  silhouetteSvg: string;
}

export interface StemConstraintConfig {
  vesselHeight: number;
  mouthY: number;
  topR: number;
  innerRadiusAtY: (yLocal: number) => number;
}

export interface PlacedStemData {
  uid: number;
  speciesId: string;
  slotIndex: number;
  /** Azimuth around vase vertical axis (radians) */
  azimuth: number;
  /** Height delta relative to species default (world units, clamped to ±0.12H) */
  heightOffset: number;
  /** Extra outward tilt delta (radians) */
  tiltOffset: number;
  /** Stem axial twist angle (radians) */
  twistAngle: number;
  /** Single damped settle animation timer on placement (seconds, 0..0.65) */
  settleTime: number;
  /** Optional smooth glide-into-vase-mouth offset on release (180ms ease-out) */
  dropOffset?: { x: number; y: number; z: number };
  dropElapsed?: number;
}

export const MAX_TOTAL_STEMS = 8;
export const CATEGORY_LIMITS: Record<FlowerCategory, number> = {
  main: 3,
  branch: 3,
  leaf: 4,
};

export const FLOWER_SPECIES: FlowerSpecies[] = [
  {
    id: 'camellia',
    name: '茶白山茶',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.50,
    archRatio: 0.06,
    minTiltDeg: 8,
    maxTiltDeg: 16,
    colors: ['#F1E2D1', '#4E6650'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 44C24 35 23 30 24 23" stroke="#5A755C" stroke-width="2.2" stroke-linecap="round"/><path d="M23 34C18 33 14 30 13 26C17 26 21 29 23 34Z" fill="#4E6650"/><path d="M25 31C30 30 34 27 35 23C31 23 27 26 25 31Z" fill="#4E6650"/><circle cx="24" cy="17" r="9" fill="#F1E2D1"/><circle cx="24" cy="17" r="5.5" fill="#E6B9AA" opacity="0.55"/><circle cx="24" cy="17" r="2.6" fill="#D6A95F"/></svg>`,
  },
  {
    id: 'peony',
    name: '朱砂芍药',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.58,
    archRatio: 0.05,
    minTiltDeg: 5,
    maxTiltDeg: 14,
    colors: ['#D9867A', '#587054'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 44C25 35 24 29 24 23" stroke="#587054" stroke-width="2.2" stroke-linecap="round"/><path d="M24 35C18 35 14 32 13 28C18 28 22 31 24 35Z" fill="#587054"/><path d="M24 10C29 9 34 13 33 18C35 22 30 26 24 25C18 26 13 22 15 18C14 13 19 9 24 10Z" fill="#F2DAD1"/><path d="M24 13C27.5 13 30 16 29 19.5C27 22 21 22 19 19.5C18 16 20.5 13 24 13Z" fill="#D9867A"/><circle cx="24" cy="17.5" r="2.4" fill="#D9B477"/></svg>`,
  },
  {
    id: 'chrysanthemum',
    name: '月白小菊',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.45,
    archRatio: 0.08,
    minTiltDeg: 12,
    maxTiltDeg: 24,
    colors: ['#F4EFE3', '#DEB98A'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 44C22 36 22 30 24 23" stroke="#56705A" stroke-width="2" stroke-linecap="round"/><g stroke="#F4EFE3" stroke-width="3" stroke-linecap="round"><line x1="24" y1="17" x2="24" y2="8"/><line x1="24" y1="17" x2="31" y2="11"/><line x1="24" y1="17" x2="33" y2="18"/><line x1="24" y1="17" x2="29" y2="24"/><line x1="24" y1="17" x2="21" y2="25"/><line x1="24" y1="17" x2="15" y2="19"/><line x1="24" y1="17" x2="17" y2="11"/></g><circle cx="24" cy="17" r="3.4" fill="#DEB98A"/></svg>`,
  },
  {
    id: 'lotus',
    name: '粉荷芙蓉',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.56,
    archRatio: 0.05,
    minTiltDeg: 5,
    maxTiltDeg: 13,
    colors: ['#E69EAC', '#7D9B6E'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 44V24" stroke="#5C7A5C" stroke-width="2.2" stroke-linecap="round"/><path d="M24 10C28 14 29 20 24 24C19 20 20 14 24 10Z" fill="#E69EAC"/><path d="M15 15C20 16 23 20 23 24C17 24 14 20 15 15Z" fill="#F5E5E1"/><path d="M33 15C28 16 25 20 25 24C31 24 34 20 33 15Z" fill="#F5E5E1"/><circle cx="24" cy="21" r="2.6" fill="#7D9B6E"/></svg>`,
  },
  {
    id: 'magnolia',
    name: '白玉兰',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.64,
    archRatio: 0.08,
    minTiltDeg: 10,
    maxTiltDeg: 22,
    colors: ['#F7F1E3', '#5E493C'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M21 44C22 34 24 26 26 19" stroke="#5E493C" stroke-width="2.2" stroke-linecap="round"/><path d="M23 31L15 24" stroke="#5E493C" stroke-width="1.8" stroke-linecap="round"/><path d="M26 8C30 12 31 18 26 21C21 18 22 12 26 8Z" fill="#F7F1E3"/><path d="M20 12C24 14 26 18 25 21C20 20 19 16 20 12Z" fill="#EAE2CE"/><path d="M32 12C28 14 26 18 27 21C32 20 33 16 32 12Z" fill="#EAE2CE"/><path d="M15 18C17 20 17 23 15 25C13 23 13 20 15 18Z" fill="#E6DFC8"/></svg>`,
  },
  {
    id: 'peachblossom',
    name: '江南碧桃',
    category: 'main',
    categoryLabel: '主花',
    outHeightRatio: 0.62,
    archRatio: 0.11,
    minTiltDeg: 12,
    maxTiltDeg: 26,
    colors: ['#F1B4C0', '#6A4B3A'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M20 44C22 33 25 23 31 11" stroke="#6A4B3A" stroke-width="2.1" stroke-linecap="round"/><path d="M24 29L15 22" stroke="#6A4B3A" stroke-width="1.7" stroke-linecap="round"/><circle cx="15" cy="21" r="4.8" fill="#F1B4C0"/><circle cx="15" cy="21" r="1.7" fill="#D46B82"/><circle cx="28" cy="17" r="5.2" fill="#F6CCD4"/><circle cx="28" cy="17" r="1.9" fill="#D46B82"/><circle cx="32" cy="10" r="3.2" fill="#E99CAE"/></svg>`,
  },
  {
    id: 'wintersweet',
    name: '腊梅疏枝',
    category: 'branch',
    categoryLabel: '姿态枝',
    outHeightRatio: 0.90,
    archRatio: 0.14,
    minTiltDeg: 20,
    maxTiltDeg: 36,
    colors: ['#E8C477', '#674A36'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M20 44C21 35 23 26 29 14L33 8" stroke="#674A36" stroke-width="2.2" stroke-linecap="round"/><path d="M23 29L15 22" stroke="#674A36" stroke-width="1.8" stroke-linecap="round"/><path d="M27 20L35 17" stroke="#674A36" stroke-width="1.6" stroke-linecap="round"/><circle cx="15" cy="21" r="3.2" fill="#E8C477"/><circle cx="29" cy="14" r="3.4" fill="#E8C477"/><circle cx="35" cy="17" r="2.6" fill="#D8A94C"/><circle cx="33" cy="8" r="2" fill="#D8A94C"/></svg>`,
  },
  {
    id: 'nandina',
    name: '南天竹果枝',
    category: 'branch',
    categoryLabel: '姿态枝',
    outHeightRatio: 0.75,
    archRatio: 0.10,
    minTiltDeg: 15,
    maxTiltDeg: 32,
    colors: ['#C64A32', '#547054'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M23 44C23 34 24 25 27 16" stroke="#66513A" stroke-width="2" stroke-linecap="round"/><path d="M24 27C19 25 15 25 13 28C17 30 21 29 24 27Z" fill="#547054"/><path d="M25 24C30 22 34 22 36 25C32 27 28 26 25 24Z" fill="#547054"/><circle cx="27" cy="14" r="2.6" fill="#C64A32"/><circle cx="23" cy="17" r="2.5" fill="#C64A32"/><circle cx="31" cy="16" r="2.4" fill="#A63B2B"/><circle cx="27" cy="19" r="2.5" fill="#C64A32"/><circle cx="24" cy="12" r="2.2" fill="#C64A32"/></svg>`,
  },
  {
    id: 'miscanthus',
    name: '银穗芒草',
    category: 'branch',
    categoryLabel: '姿态枝',
    outHeightRatio: 0.95,
    archRatio: 0.09,
    minTiltDeg: 8,
    maxTiltDeg: 20,
    colors: ['#E3D6B9', '#66745E'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M22 44C22 34 24 22 29 10" stroke="#66745E" stroke-width="1.8" stroke-linecap="round"/><path d="M25 22C29 18 33 13 35 9" stroke="#E3D6B9" stroke-width="2.2" stroke-linecap="round"/><path d="M26 19C24 14 25 10 27 6" stroke="#E3D6B9" stroke-width="2.2" stroke-linecap="round"/><path d="M27 16C32 15 35 13 37 11" stroke="#C8B995" stroke-width="2" stroke-linecap="round"/><path d="M25 24C21 19 20 15 21 10" stroke="#C8B995" stroke-width="2" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'pine',
    name: '苍松虬枝',
    category: 'branch',
    categoryLabel: '姿态枝',
    outHeightRatio: 0.84,
    archRatio: 0.16,
    minTiltDeg: 18,
    maxTiltDeg: 35,
    colors: ['#3E624D', '#533D2E'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M19 44C20 35 23 27 29 18L34 14" stroke="#533D2E" stroke-width="2.4" stroke-linecap="round"/><path d="M23 29L14 23" stroke="#533D2E" stroke-width="2" stroke-linecap="round"/><g stroke="#3E624D" stroke-width="1.8" stroke-linecap="round"><line x1="14" y1="23" x2="9" y2="18"/><line x1="14" y1="23" x2="12" y2="16"/><line x1="14" y1="23" x2="17" y2="16"/><line x1="31" y1="16" x2="27" y2="9"/><line x1="31" y1="16" x2="32" y2="8"/><line x1="31" y1="16" x2="37" y2="10"/><line x1="31" y1="16" x2="39" y2="15"/></g></svg>`,
  },
  {
    id: 'persimmon',
    name: '丹柿果枝',
    category: 'branch',
    categoryLabel: '姿态枝',
    outHeightRatio: 0.78,
    archRatio: 0.13,
    minTiltDeg: 14,
    maxTiltDeg: 30,
    colors: ['#D65A2B', '#5E4332'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M20 44C22 34 25 25 30 14" stroke="#5E4332" stroke-width="2.2" stroke-linecap="round"/><path d="M24 27L16 22" stroke="#5E4332" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="16" cy="24" rx="5" ry="4.2" fill="#D65A2B"/><ellipse cx="30" cy="17" rx="5.5" ry="4.5" fill="#C44820"/><path d="M28 13L30 14.5L32 13" stroke="#4C5A3B" stroke-width="1.8" stroke-linecap="round"/><path d="M14 20L16 21.5L18 20" stroke="#4C5A3B" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  },
  {
    id: 'bamboo',
    name: '青竹叶',
    category: 'leaf',
    categoryLabel: '衬叶',
    outHeightRatio: 0.63,
    archRatio: 0.13,
    minTiltDeg: 18,
    maxTiltDeg: 32,
    colors: ['#557354', '#BBC39B'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M21 44C22 34 24 24 28 12" stroke="#4D684E" stroke-width="2" stroke-linecap="round"/><path d="M25 24C19 21 14 19 11 15C16 15 21 19 25 24Z" fill="#557354"/><path d="M26 20C32 17 36 15 39 11C34 11 29 15 26 20Z" fill="#557354"/><path d="M23 32C17 30 13 29 10 26C15 26 20 28 23 32Z" fill="#3E5D48"/><path d="M28 13C31 10 34 8 36 6C32 6 29 9 28 13Z" fill="#BBC39B"/></svg>`,
  },
  {
    id: 'spirea',
    name: '银叶雪柳',
    category: 'leaf',
    categoryLabel: '衬叶',
    outHeightRatio: 0.72,
    archRatio: 0.12,
    minTiltDeg: 12,
    maxTiltDeg: 28,
    colors: ['#A8AF9D', '#69735F'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M20 44C21 32 25 20 33 10" stroke="#69735F" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="21" cy="28" rx="4.2" ry="2.1" transform="rotate(-35 21 28)" fill="#A8AF9D"/><ellipse cx="28" cy="24" rx="4.2" ry="2.1" transform="rotate(20 28 24)" fill="#D5D8C8"/><ellipse cx="24" cy="19" rx="3.8" ry="1.9" transform="rotate(-40 24 19)" fill="#D5D8C8"/><ellipse cx="32" cy="16" rx="3.8" ry="1.8" transform="rotate(15 32 16)" fill="#A8AF9D"/><ellipse cx="33" cy="10" rx="3.2" ry="1.6" transform="rotate(-20 33 10)" fill="#D5D8C8"/></svg>`,
  },
  {
    id: 'ginkgo',
    name: '金秋银杏',
    category: 'leaf',
    categoryLabel: '衬叶',
    outHeightRatio: 0.74,
    archRatio: 0.12,
    minTiltDeg: 14,
    maxTiltDeg: 30,
    colors: ['#DFB44D', '#695542'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M21 44C22 33 25 22 30 12" stroke="#695542" stroke-width="2" stroke-linecap="round"/><path d="M22 27C16 25 12 20 14 16C17 17 18 19 20 17C22 19 23 23 22 27Z" fill="#DFB44D"/><path d="M27 21C32 20 37 16 36 12C33 13 31 15 30 13C28 15 27 18 27 21Z" fill="#C99935"/><path d="M30 12C26 9 25 5 29 4C31 6 31 7 33 5C35 7 33 11 30 12Z" fill="#DFB44D"/></svg>`,
  },
  {
    id: 'orchid',
    name: '幽兰剑叶',
    category: 'leaf',
    categoryLabel: '衬叶',
    outHeightRatio: 0.68,
    archRatio: 0.15,
    minTiltDeg: 15,
    maxTiltDeg: 34,
    colors: ['#4E775C', '#DCE5C8'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M24 44C21 31 17 20 11 12" stroke="#3D614B" stroke-width="2.4" stroke-linecap="round"/><path d="M24 44C24 30 27 19 34 11" stroke="#4E775C" stroke-width="2.4" stroke-linecap="round"/><path d="M24 44C26 33 32 25 39 20" stroke="#3D614B" stroke-width="2" stroke-linecap="round"/><circle cx="29" cy="17" r="3" fill="#DCE5C8"/><circle cx="29" cy="17" r="1.2" fill="#C97B6C"/></svg>`,
  },
  {
    id: 'eucalyptus',
    name: '银圆尤加利',
    category: 'leaf',
    categoryLabel: '衬叶',
    outHeightRatio: 0.82,
    archRatio: 0.11,
    minTiltDeg: 10,
    maxTiltDeg: 26,
    colors: ['#8FAEA4', '#6B7E74'],
    silhouetteSvg: `<svg viewBox="0 0 48 48" fill="none"><path d="M22 44C23 32 25 20 29 9" stroke="#6B7E74" stroke-width="1.8" stroke-linecap="round"/><circle cx="19" cy="31" r="4" fill="#86A49B"/><circle cx="27" cy="29" r="4" fill="#9EB7AE"/><circle cx="21" cy="22" r="3.6" fill="#9EB7AE"/><circle cx="29" cy="20" r="3.6" fill="#86A49B"/><circle cx="24" cy="14" r="3.2" fill="#86A49B"/><circle cx="31" cy="12" r="3" fill="#9EB7AE"/></svg>`,
  },
];

export function getFlowerSpecies(id: string): FlowerSpecies {
  return FLOWER_SPECIES.find((s) => s.id === id) ?? FLOWER_SPECIES[0];
}

/** Creates a curved low-poly petal BufferGeometry (cupped oval, never a sphere!) */
function createCurvedPetalGeometry(
  width: number,
  length: number,
  cupDepth: number,
  tipTaper = 0.55,
): THREE.BufferGeometry {
  const segU = 4;
  const segV = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = base, 1 = tip
    // Natural teardrop/obovate petal width profile
    const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1 - (1 - tipTaper) * v * 0.35);
    const y = v * length;
    // Gentle outward arch along petal length
    const archZ = Math.sin(v * Math.PI) * cupDepth - v * v * cupDepth * 0.45;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across width
      const s = u * 2 - 1; // -1..1
      const x = s * width * 0.5 * widthProfile;
      // Transverse cupping so petals catch soft studio light realistically
      const cupZ = (1 - s * s) * cupDepth * 0.48 * Math.sin(v * Math.PI);
      positions.push(x, y, archZ + cupZ);
      uvs.push(u, v);
    }
  }

  const rowStride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a curved, slightly twisted botanical leaf with subtle central fold */
function createCurvedLeafGeometry(
  width: number,
  length: number,
  arch: number,
  twist = 0.16,
): THREE.BufferGeometry {
  const segU = 4;
  const segV = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const profile = Math.sin(Math.pow(v, 0.8) * Math.PI);
    const y = v * length;
    const droopZ = -v * v * arch;
    const angle = v * twist;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let iu = 0; iu <= segU; iu++) {
      const s = (iu / segU) * 2 - 1;
      const lx = s * width * 0.5 * profile;
      // V-fold along midrib
      const lz = Math.abs(s) * width * 0.11 * profile;
      const rx = lx * cosA - lz * sinA;
      const rz = lx * sinA + lz * cosA + droopZ;
      positions.push(rx, y, rz);
    }
  }

  const rowStride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * rowStride + iu;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function makeMat(
  hex: number,
  roughness: number,
  opacity: number,
  doubleSide = true,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness,
    metalness: 0.02,
    transparent: opacity < 0.99,
    opacity,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
}

/**
 * Computes the 16-point collision-constrained stem curve in vase-local coordinates
 * (where y=0 is vase bottom, y=mouthY is vase rim).
 * Strictly enforces radialDistance <= innerRadiusAtY - safetyMargin below mouthY + 0.08H
 * so stems NEVER clip through the user's custom pottery wall!
 */
export function buildConstrainedStemCurve(
  stem: PlacedStemData,
  species: FlowerSpecies,
  cfg: StemConstraintConfig,
): { curve: THREE.CatmullRomCurve3; tipPoint: THREE.Vector3; tipTangent: THREE.Vector3 } {
  const H = cfg.vesselHeight;
  const mouthY = cfg.mouthY;
  const topR = cfg.topR;

  const insertDepth = 0.10 * H;
  const outHeight = Math.max(
    0.26 * H,
    species.outHeightRatio * H + Math.max(-0.12 * H, Math.min(0.12 * H, stem.heightOffset)),
  );

  const baseTiltDeg = (species.minTiltDeg + species.maxTiltDeg) * 0.5;
  const tiltRad = Math.max(
    0.04,
    Math.min((38 * Math.PI) / 180, (baseTiltDeg * Math.PI) / 180 + stem.tiltOffset),
  );
  const archDist = species.archRatio * H;

  // 6 angular mouth slots spaced cleanly inside topR
  const slotR = Math.min(0.58 * topR, Math.max(0.02, topR - 0.035 * H));
  const dirX = Math.cos(stem.azimuth);
  const dirZ = Math.sin(stem.azimuth);
  // Subtle perpendicular S-bend for natural botanical grace
  const perpX = -dirZ;
  const perpZ = dirX;

  const sampleCount = 16;
  const pts: THREE.Vector3[] = [];
  const safety = Math.max(0.015 * H, 0.04 * topR);

  for (let i = 0; i < sampleCount; i++) {
    const t = i / (sampleCount - 1);
    const y = mouthY - insertDepth + t * (insertDepth + outHeight);
    const aboveMouth = Math.max(0, y - mouthY);

    // Base radial progress: starts slightly inward at root, rises through mouth slot, then leans out gracefully
    let radial = slotR * (0.55 + 0.45 * Math.min(1, t / 0.25));
    if (aboveMouth > 0) {
      const u = aboveMouth / Math.max(0.01, outHeight);
      // Smooth cantilever curve starting gently after clearing rim + 0.08H
      const leanOut = Math.tan(tiltRad) * aboveMouth * (0.45 + 0.55 * u);
      const archCurve = Math.sin(u * Math.PI * 0.85) * archDist;
      radial += leanOut + archCurve;
    }

    // Hard collision constraint inside and just above the vase mouth!
    if (y <= mouthY + 0.08 * H) {
      const innerR = cfg.innerRadiusAtY(Math.min(mouthY, Math.max(0.1, y)));
      const maxAllowedR = Math.max(0.01, innerR - safety);
      if (radial > maxAllowedR) {
        radial = maxAllowedR;
      }
    }

    const gentleSway = Math.sin(t * Math.PI * 1.4 + stem.twistAngle) * archDist * 0.18 * Math.max(0, (y - mouthY) / outHeight);
    const px = dirX * radial + perpX * gentleSway;
    const pz = dirZ * radial + perpZ * gentleSway;
    pts.push(new THREE.Vector3(px, y, pz));
  }

  const curve = new THREE.CatmullRomCurve3(pts);
  const tipPoint = curve.getPoint(1);
  const tipTangent = curve.getTangent(1).normalize();
  return { curve, tipPoint, tipTangent };
}

/** Builds a complete low-poly procedural 3D botanical stem group ready to mount inside the vase */
export function buildFlowerStemGroup(
  stem: PlacedStemData,
  cfg: StemConstraintConfig,
  opacity = 1,
): THREE.Group {
  const species = getFlowerSpecies(stem.speciesId);
  const H = cfg.vesselHeight;
  const group = new THREE.Group();
  group.userData = { stemUid: stem.uid, speciesId: stem.speciesId };

  const { curve, tipPoint, tipTangent } = buildConstrainedStemCurve(stem, species, cfg);

  // Stem thickness scaled cleanly to vessel height
  const stemRadius =
    species.category === 'branch'
      ? 0.0115 * H
      : species.category === 'leaf'
        ? 0.0085 * H
        : 0.0125 * H;

  const stemHex =
    species.id === 'wintersweet'
      ? 0x674a36
      : species.id === 'nandina'
        ? 0x66513a
        : species.id === 'magnolia' || species.id === 'persimmon'
          ? 0x5e4738
          : species.id === 'peachblossom'
            ? 0x6a4b3a
            : species.id === 'pine'
              ? 0x533d2e
              : species.id === 'ginkgo'
                ? 0x695542
                : species.id === 'eucalyptus'
                  ? 0x6b7e74
                  : species.id === 'miscanthus'
                    ? 0x66745e
                    : species.id === 'spirea'
                      ? 0x69735f
                      : 0x4e6650;

  const stemGeo = new THREE.TubeGeometry(curve, 20, stemRadius, 7, false);
  const stemMesh = new THREE.Mesh(stemGeo, makeMat(stemHex, 0.72, opacity, false));
  stemMesh.userData = { stemUid: stem.uid };
  group.add(stemMesh);

  // Helper to attach oriented blooms/leaves onto the stem
  const upVec = new THREE.Vector3(0, 1, 0);

  if (species.id === 'camellia') {
    const head = buildCamelliaBloom(H, opacity);
    head.position.copy(tipPoint);
    // Main blooms gently turn ~10° toward camera (+Z) so they showcase gracefully
    const faceDir = tipTangent.clone().lerp(new THREE.Vector3(0, 0.78, 0.62).normalize(), 0.42).normalize();
    head.quaternion.setFromUnitVectors(upVec, faceDir);
    group.add(head);
    addStemLeaves(group, curve, [0.52, 0.68, 0.8], H, 0x4e6650, 0x3a523e, 0.07 * H, 0.16 * H, opacity, stem.uid);
  } else if (species.id === 'peony') {
    const head = buildPeonyBloom(H, opacity);
    head.position.copy(tipPoint);
    const faceDir = tipTangent.clone().lerp(new THREE.Vector3(0, 0.8, 0.58).normalize(), 0.42).normalize();
    head.quaternion.setFromUnitVectors(upVec, faceDir);
    group.add(head);
    addStemLeaves(group, curve, [0.48, 0.66, 0.78], H, 0x587054, 0x41593f, 0.075 * H, 0.17 * H, opacity, stem.uid);
  } else if (species.id === 'chrysanthemum') {
    const head = buildChrysanthemumBloom(H, opacity);
    head.position.copy(tipPoint);
    const faceDir = tipTangent.clone().lerp(new THREE.Vector3(0, 0.76, 0.65).normalize(), 0.46).normalize();
    head.quaternion.setFromUnitVectors(upVec, faceDir);
    group.add(head);
    addStemLeaves(group, curve, [0.54, 0.72], H, 0x56705a, 0x3e5642, 0.055 * H, 0.13 * H, opacity, stem.uid);
  } else if (species.id === 'lotus') {
    const head = buildLotusBloom(H, opacity);
    head.position.copy(tipPoint);
    const faceDir = tipTangent.clone().lerp(new THREE.Vector3(0, 0.84, 0.54).normalize(), 0.38).normalize();
    head.quaternion.setFromUnitVectors(upVec, faceDir);
    group.add(head);
    addStemLeaves(group, curve, [0.56], H, 0x567758, 0x3e5c42, 0.08 * H, 0.16 * H, opacity, stem.uid);
  } else if (species.id === 'magnolia') {
    buildMagnoliaDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'peachblossom') {
    buildPeachBlossomDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'wintersweet') {
    buildWintersweetDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'nandina') {
    buildNandinaDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'miscanthus') {
    buildMiscanthusPlume(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'pine') {
    buildPineDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'persimmon') {
    buildPersimmonDetails(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'bamboo') {
    buildBambooFoliage(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'spirea') {
    buildSpireaFoliage(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'ginkgo') {
    buildGinkgoFoliage(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'orchid') {
    buildOrchidFoliage(group, curve, H, opacity, stem.uid);
  } else if (species.id === 'eucalyptus') {
    buildEucalyptusFoliage(group, curve, H, opacity, stem.uid);
  }

  // Stamp stemUid on every child mesh so raycast selection hits any part of the flower cleanly
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.stemUid = stem.uid;
    }
  });

  return group;
}

function buildCamelliaBloom(H: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const outerGeo = createCurvedPetalGeometry(0.115 * H, 0.145 * H, 0.032 * H, 0.82);
  const innerGeo = createCurvedPetalGeometry(0.088 * H, 0.112 * H, 0.034 * H, 0.78);
  const outerMat = makeMat(0xf1e2d1, 0.60, opacity);
  const innerMat = makeMat(0xe7bfb2, 0.58, opacity);

  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(outerGeo, outerMat);
    const a = (i / 6) * Math.PI * 2;
    p.rotation.y = a;
    p.rotation.x = 1.02;
    p.position.set(Math.sin(a) * 0.014 * H, 0.005 * H, Math.cos(a) * 0.014 * H);
    g.add(p);
  }
  for (let i = 0; i < 5; i++) {
    const p = new THREE.Mesh(innerGeo, innerMat);
    const a = ((i + 0.5) / 5) * Math.PI * 2;
    p.rotation.y = a;
    p.rotation.x = 0.64;
    p.position.set(Math.sin(a) * 0.009 * H, 0.018 * H, Math.cos(a) * 0.009 * H);
    g.add(p);
  }
  const stamen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024 * H, 0.016 * H, 0.035 * H, 10),
    makeMat(0xd6a95f, 0.68, opacity, false),
  );
  stamen.position.y = 0.03 * H;
  g.add(stamen);
  return g;
}

function buildPeonyBloom(H: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const l1Geo = createCurvedPetalGeometry(0.125 * H, 0.165 * H, 0.04 * H, 0.85);
  const l2Geo = createCurvedPetalGeometry(0.105 * H, 0.135 * H, 0.042 * H, 0.8);
  const l3Geo = createCurvedPetalGeometry(0.08 * H, 0.102 * H, 0.038 * H, 0.72);
  const outerMat = makeMat(0xf2dad1, 0.62, opacity);
  const midMat = makeMat(0xe5aba0, 0.58, opacity);
  const innerMat = makeMat(0xd9867a, 0.56, opacity);

  const layers: [number, THREE.BufferGeometry, THREE.MeshStandardMaterial, number, number][] = [
    [6, l1Geo, outerMat, 1.08, 0.004 * H],
    [6, l2Geo, midMat, 0.78, 0.016 * H],
    [5, l3Geo, innerMat, 0.48, 0.028 * H],
  ];
  layers.forEach(([count, geo, mat, tilt, yOff], li) => {
    for (let i = 0; i < count; i++) {
      const p = new THREE.Mesh(geo, mat);
      const a = ((i + li * 0.35) / count) * Math.PI * 2;
      p.rotation.y = a;
      p.rotation.x = tilt + (i % 2) * 0.08;
      p.position.set(Math.sin(a) * 0.012 * H, yOff, Math.cos(a) * 0.012 * H);
      g.add(p);
    }
  });
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.028 * H, 10, 8),
    makeMat(0xd9b477, 0.65, opacity, false),
  );
  core.scale.set(1, 0.65, 1);
  core.position.y = 0.036 * H;
  g.add(core);
  return g;
}

function buildChrysanthemumBloom(H: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const petalGeo = createCurvedPetalGeometry(0.044 * H, 0.132 * H, 0.018 * H, 0.62);
  const petalMat = makeMat(0xf4efe3, 0.60, opacity);
  const baseRingMat = makeMat(0xd3b887, 0.65, opacity);

  for (let i = 0; i < 12; i++) {
    const p = new THREE.Mesh(petalGeo, petalMat);
    const a = (i / 12) * Math.PI * 2;
    p.rotation.y = a;
    p.rotation.x = 1.24 + (i % 2) * 0.09;
    p.position.set(Math.sin(a) * 0.018 * H, 0.008 * H, Math.cos(a) * 0.018 * H);
    g.add(p);
  }
  const disc = new THREE.Mesh(
    new THREE.SphereGeometry(0.036 * H, 12, 8),
    makeMat(0xdeb98a, 0.68, opacity, false),
  );
  disc.scale.set(1, 0.55, 1);
  disc.position.y = 0.02 * H;
  g.add(disc);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028 * H, 0.018 * H, 0.014 * H, 10),
    baseRingMat,
  );
  collar.position.y = 0.008 * H;
  g.add(collar);
  return g;
}

function buildWintersweetDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const woodMat = makeMat(0x674a36, 0.78, opacity, false);
  const petalGeo = createCurvedPetalGeometry(0.022 * H, 0.038 * H, 0.01 * H, 0.65);
  const petalMat = makeMat(0xe8c477, 0.58, opacity);
  const coreMat = makeMat(0x9c6b42, 0.68, opacity, false);
  const budMat = makeMat(0xd8a94c, 0.62, opacity, false);

  const makeSmallBlossom = (pos: THREE.Vector3, dir: THREE.Vector3) => {
    const b = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(petalGeo, petalMat);
      p.rotation.y = (i / 5) * Math.PI * 2;
      p.rotation.x = 0.95;
      b.add(p);
    }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.011 * H, 8, 6), coreMat);
    c.position.y = 0.008 * H;
    b.add(c);
    b.position.copy(pos);
    b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    group.add(b);
  };

  // Add 2 graceful angular side twigs with tiny wax blossoms & round golden buds
  const nodes: [number, number, number][] = [
    [0.56, -0.14 * H, 0.08 * H],
    [0.74, 0.15 * H, -0.05 * H],
  ];
  nodes.forEach(([t, ox, oz]) => {
    const origin = curve.getPoint(t);
    const mid = origin.clone().add(new THREE.Vector3(ox * 0.55, 0.07 * H, oz * 0.55));
    const end = origin.clone().add(new THREE.Vector3(ox, 0.14 * H, oz));
    const twigCurve = new THREE.CatmullRomCurve3([origin, mid, end]);
    const twig = new THREE.Mesh(new THREE.TubeGeometry(twigCurve, 8, 0.0065 * H, 6, false), woodMat);
    twig.userData.stemUid = uid;
    group.add(twig);
    makeSmallBlossom(mid, new THREE.Vector3(ox, 0.12 * H, 0.12 * H));
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.016 * H, 8, 8), budMat);
    bud.position.copy(end);
    group.add(bud);
  });

  makeSmallBlossom(curve.getPoint(0.86), new THREE.Vector3(0.2, 0.8, 0.5));
  makeSmallBlossom(curve.getPoint(0.97), new THREE.Vector3(-0.15, 0.85, 0.45));
}

function buildNandinaDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const berryGeo = new THREE.SphereGeometry(0.023 * H, 10, 8);
  const brightMat = makeMat(0xc64a32, 0.48, opacity, false);
  const darkMat = makeMat(0xa63b2b, 0.54, opacity, false);
  const twigMat = makeMat(0x66513a, 0.76, opacity, false);

  const tip = curve.getPoint(0.92);
  const offsets: [number, number, number][] = [
    [0.0, 0.05 * H, 0.0],
    [0.045 * H, 0.025 * H, 0.025 * H],
    [-0.042 * H, 0.02 * H, 0.03 * H],
    [0.028 * H, -0.025 * H, -0.02 * H],
    [-0.032 * H, -0.03 * H, 0.018 * H],
    [0.015 * H, 0.075 * H, -0.018 * H],
    [-0.018 * H, -0.055 * H, 0.042 * H],
  ];
  offsets.forEach(([ox, oy, oz], idx) => {
    const pos = tip.clone().add(new THREE.Vector3(ox, oy, oz));
    const pedicel = new THREE.CatmullRomCurve3([tip, pos]);
    const subTwig = new THREE.Mesh(new THREE.TubeGeometry(pedicel, 4, 0.004 * H, 5, false), twigMat);
    subTwig.userData.stemUid = uid;
    group.add(subTwig);
    const berry = new THREE.Mesh(berryGeo, idx % 3 === 0 ? darkMat : brightMat);
    berry.position.copy(pos);
    group.add(berry);
  });

  addStemLeaves(group, curve, [0.55, 0.68, 0.78], H, 0x547054, 0x3d573e, 0.05 * H, 0.14 * H, opacity, uid);
}

function buildMiscanthusPlume(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const lightMat = makeMat(0xe3d6b9, 0.72, opacity);
  const shadeMat = makeMat(0xc8b995, 0.74, opacity);
  const plumeGeo = createCurvedLeafGeometry(0.034 * H, 0.24 * H, 0.08 * H, 0.28);

  const count = 9;
  for (let i = 0; i < count; i++) {
    const t = 0.68 + (i / (count - 1)) * 0.30;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const plume = new THREE.Mesh(plumeGeo, i % 2 === 0 ? lightMat : shadeMat);
    plume.position.copy(p);
    const spreadAngle = (i / count) * Math.PI * 2;
    const dir = tan
      .clone()
      .add(new THREE.Vector3(Math.cos(spreadAngle) * 0.42, 0.22, Math.sin(spreadAngle) * 0.42))
      .normalize();
    plume.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    plume.scale.setScalar(0.75 + (1 - (t - 0.68) / 0.3) * 0.45);
    plume.userData.stemUid = uid;
    group.add(plume);
  }
}

function buildBambooFoliage(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const frontMat = makeMat(0x557354, 0.68, opacity);
  const backMat = makeMat(0x3e5d48, 0.70, opacity);
  const midribMat = makeMat(0xbbc39b, 0.65, opacity, false);

  const nodes = [0.54, 0.72, 0.89];
  nodes.forEach((t, idx) => {
    const origin = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const leafLen = (0.21 - idx * 0.022) * H;
    const leafW = 0.044 * H;
    const leafGeo = createCurvedLeafGeometry(leafW, leafLen, 0.045 * H, 0.22);

    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(leafGeo, side > 0 ? frontMat : backMat);
      leaf.position.copy(origin);
      const yaw = idx * 0.9 + (side > 0 ? 0.55 : -0.55);
      const dir = tan
        .clone()
        .add(new THREE.Vector3(Math.cos(yaw) * 0.72, 0.22, Math.sin(yaw) * 0.55))
        .normalize();
      leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      leaf.userData.stemUid = uid;
      group.add(leaf);

      // Subtle pale midrib line along leaf center
      const rib = new THREE.Mesh(
        new THREE.CylinderGeometry(0.002 * H, 0.0025 * H, leafLen * 0.85, 4),
        midribMat,
      );
      rib.position.y = leafLen * 0.42;
      leaf.add(rib);
    }
  });
}

function buildSpireaFoliage(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const sageMat = makeMat(0xa8af9d, 0.68, opacity);
  const silverMat = makeMat(0xd5d8c8, 0.66, opacity);
  const leafGeo = createCurvedLeafGeometry(0.036 * H, 0.095 * H, 0.022 * H, 0.14);

  const count = 7;
  for (let i = 0; i < count; i++) {
    const t = 0.48 + (i / (count - 1)) * 0.48;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const leaf = new THREE.Mesh(leafGeo, i % 2 === 0 ? sageMat : silverMat);
    leaf.position.copy(p);
    const angle = i * 1.45;
    const dir = tan
      .clone()
      .add(new THREE.Vector3(Math.cos(angle) * 0.68, 0.18, Math.sin(angle) * 0.62))
      .normalize();
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    leaf.userData.stemUid = uid;
    group.add(leaf);
  }
}

function addStemLeaves(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  ts: number[],
  H: number,
  frontHex: number,
  backHex: number,
  w: number,
  len: number,
  opacity: number,
  uid: number,
): void {
  const frontMat = makeMat(frontHex, 0.68, opacity);
  const backMat = makeMat(backHex, 0.70, opacity);
  const geo = createCurvedLeafGeometry(w, len, 0.035 * H, 0.18);

  ts.forEach((t, idx) => {
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const leaf = new THREE.Mesh(geo, idx % 2 === 0 ? frontMat : backMat);
    leaf.position.copy(p);
    const yaw = idx * 2.15 + 0.5;
    const dir = tan
      .clone()
      .add(new THREE.Vector3(Math.cos(yaw) * 0.78, 0.16, Math.sin(yaw) * 0.65))
      .normalize();
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    leaf.userData.stemUid = uid;
    group.add(leaf);
  });
}

export function disposeGroupResources(group: THREE.Object3D): void {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material?.dispose();
      }
    }
  });
}

// =========================================================================
// 8 Additional Oriental Song-Dynasty Procedural Botanicals
// =========================================================================

function buildLotusBloom(H: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const outerGeo = createCurvedPetalGeometry(0.095 * H, 0.175 * H, 0.036 * H, 0.35);
  const innerGeo = createCurvedPetalGeometry(0.075 * H, 0.145 * H, 0.038 * H, 0.32);
  const outerMat = makeMat(0xf5e5e1, 0.58, opacity);
  const innerMat = makeMat(0xe69eac, 0.56, opacity);

  for (let i = 0; i < 8; i++) {
    const p = new THREE.Mesh(outerGeo, outerMat);
    const a = (i / 8) * Math.PI * 2;
    p.rotation.y = a;
    p.rotation.x = 0.92;
    p.position.set(Math.sin(a) * 0.015 * H, 0.005 * H, Math.cos(a) * 0.015 * H);
    g.add(p);
  }
  for (let i = 0; i < 6; i++) {
    const p = new THREE.Mesh(innerGeo, innerMat);
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    p.rotation.y = a;
    p.rotation.x = 0.52;
    p.position.set(Math.sin(a) * 0.01 * H, 0.014 * H, Math.cos(a) * 0.01 * H);
    g.add(p);
  }
  const pod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034 * H, 0.018 * H, 0.044 * H, 12),
    makeMat(0x7d9b6e, 0.68, opacity, false),
  );
  pod.position.y = 0.036 * H;
  g.add(pod);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.036 * H, 0.006 * H, 6, 16),
    makeMat(0xe3c06b, 0.65, opacity, false),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.032 * H;
  g.add(ring);
  return g;
}

function buildMagnoliaDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const woodMat = makeMat(0x5e493c, 0.76, opacity, false);
  const petalGeo = createCurvedPetalGeometry(0.082 * H, 0.16 * H, 0.042 * H, 0.58);
  const ivoryMat = makeMat(0xf7f1e3, 0.56, opacity);
  const creamMat = makeMat(0xe8dfc9, 0.60, opacity);
  const budMat = makeMat(0xd6d2be, 0.72, opacity, false);

  const makeGoblet = (pos: THREE.Vector3, dir: THREE.Vector3, scale: number) => {
    const g = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(petalGeo, i % 2 === 0 ? ivoryMat : creamMat);
      p.rotation.y = (i / 6) * Math.PI * 2;
      p.rotation.x = 0.44 + (i % 2) * 0.14;
      g.add(p);
    }
    const core = new THREE.Mesh(
      new THREE.ConeGeometry(0.016 * H, 0.052 * H, 8),
      makeMat(0xd9c37a, 0.65, opacity, false),
    );
    core.position.y = 0.035 * H;
    g.add(core);
    g.scale.setScalar(scale);
    g.position.copy(pos);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    group.add(g);
  };

  // Main upper blossom
  makeGoblet(curve.getPoint(0.98), new THREE.Vector3(0.12, 0.92, 0.36), 1.0);

  // Sculptural side fork with a second smaller blossom + velvety bud
  const forkBase = curve.getPoint(0.62);
  const forkTip = forkBase.clone().add(new THREE.Vector3(-0.14 * H, 0.14 * H, 0.07 * H));
  const twig = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([forkBase, forkTip]), 6, 0.0075 * H, 6, false),
    woodMat,
  );
  twig.userData.stemUid = uid;
  group.add(twig);
  makeGoblet(forkTip, new THREE.Vector3(-0.24, 0.88, 0.42), 0.78);

  const budPos = curve.getPoint(0.80).clone().add(new THREE.Vector3(0.06 * H, 0.05 * H, 0.02 * H));
  const bud = new THREE.Mesh(new THREE.ConeGeometry(0.022 * H, 0.075 * H, 8), budMat);
  bud.position.copy(budPos);
  bud.rotation.z = -0.35;
  group.add(bud);
}

function buildPeachBlossomDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const woodMat = makeMat(0x6a4b3a, 0.76, opacity, false);
  const petalGeo = createCurvedPetalGeometry(0.038 * H, 0.056 * H, 0.014 * H, 0.72);
  const blushMat = makeMat(0xf4c4cd, 0.58, opacity);
  const deepMat = makeMat(0xdf8296, 0.58, opacity);
  const coreMat = makeMat(0xdcb463, 0.65, opacity, false);

  const makePeachFlower = (pos: THREE.Vector3, dir: THREE.Vector3, scale = 1) => {
    const f = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const p = new THREE.Mesh(petalGeo, i % 2 === 0 ? blushMat : deepMat);
      p.rotation.y = (i / 5) * Math.PI * 2;
      p.rotation.x = 1.02;
      f.add(p);
    }
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.013 * H, 8, 6), coreMat);
    c.position.y = 0.01 * H;
    f.add(c);
    f.scale.setScalar(scale);
    f.position.copy(pos);
    f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    group.add(f);
  };

  const b1 = curve.getPoint(0.58);
  const b1Tip = b1.clone().add(new THREE.Vector3(-0.13 * H, 0.12 * H, 0.07 * H));
  const twig = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([b1, b1Tip]), 6, 0.0065 * H, 6, false),
    woodMat,
  );
  twig.userData.stemUid = uid;
  group.add(twig);

  makePeachFlower(b1Tip, new THREE.Vector3(-0.2, 0.78, 0.58), 0.95);
  makePeachFlower(curve.getPoint(0.72), new THREE.Vector3(0.25, 0.75, 0.6), 1.05);
  makePeachFlower(curve.getPoint(0.86), new THREE.Vector3(-0.1, 0.82, 0.56), 0.9);
  makePeachFlower(curve.getPoint(0.97), new THREE.Vector3(0.18, 0.88, 0.45), 0.82);
  addStemLeaves(group, curve, [0.50, 0.78], H, 0x729166, 0x52704a, 0.038 * H, 0.105 * H, opacity, uid);
}

function buildPineDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const woodMat = makeMat(0x533d2e, 0.80, opacity, false);
  const needleDark = makeMat(0x355442, 0.70, opacity, false);
  const needleLight = makeMat(0x496c56, 0.68, opacity, false);
  const needleGeo = new THREE.CylinderGeometry(0.0022 * H, 0.0042 * H, 0.135 * H, 4);
  needleGeo.translate(0, 0.067 * H, 0);

  const makeNeedleTuft = (center: THREE.Vector3, baseDir: THREE.Vector3) => {
    const tuft = new THREE.Group();
    const count = 11;
    for (let i = 0; i < count; i++) {
      const n = new THREE.Mesh(needleGeo, i % 2 === 0 ? needleDark : needleLight);
      const a = (i / count) * Math.PI * 2;
      const spread = 0.45 + (i % 3) * 0.22;
      const dir = new THREE.Vector3(Math.cos(a) * spread, 0.85, Math.sin(a) * spread).normalize();
      n.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      tuft.add(n);
    }
    tuft.position.copy(center);
    tuft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), baseDir.clone().normalize());
    group.add(tuft);
  };

  // Two gnarled side boughs + crown tuft + tiny sculpted pine cone
  const forks: [number, number, number][] = [
    [0.58, -0.15 * H, 0.06 * H],
    [0.78, 0.14 * H, -0.04 * H],
  ];
  forks.forEach(([t, ox, oz]) => {
    const p0 = curve.getPoint(t);
    const p1 = p0.clone().add(new THREE.Vector3(ox, 0.11 * H, oz));
    const sub = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p0, p1]), 6, 0.0075 * H, 6, false),
      woodMat,
    );
    sub.userData.stemUid = uid;
    group.add(sub);
    makeNeedleTuft(p1, new THREE.Vector3(ox, 0.18 * H, 0.08 * H));
  });

  makeNeedleTuft(curve.getPoint(0.98), new THREE.Vector3(0.08, 0.95, 0.25));

  // Small pine cone tucked near upper fork
  const cone = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.032 * H, 0),
    makeMat(0x7b583e, 0.78, opacity, false),
  );
  cone.scale.set(0.82, 1.18, 0.82);
  cone.position.copy(curve.getPoint(0.75)).add(new THREE.Vector3(0.035 * H, 0.02 * H, 0.03 * H));
  group.add(cone);
}

function buildPersimmonDetails(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const woodMat = makeMat(0x5e4332, 0.78, opacity, false);
  const fruitBright = makeMat(0xd65a2b, 0.44, opacity, false);
  const fruitDeep = makeMat(0xc44820, 0.48, opacity, false);
  const calyxMat = makeMat(0x4c5a3b, 0.74, opacity);
  const fruitGeo = new THREE.SphereGeometry(0.062 * H, 14, 12);
  fruitGeo.scale(1.06, 0.82, 1.06);
  const calyxGeo = createCurvedPetalGeometry(0.032 * H, 0.048 * H, 0.008 * H, 0.4);

  const addPersimmon = (pos: THREE.Vector3, scale: number, deep: boolean) => {
    const f = new THREE.Group();
    const body = new THREE.Mesh(fruitGeo, deep ? fruitDeep : fruitBright);
    f.add(body);
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(calyxGeo, calyxMat);
      c.rotation.y = (i / 4) * Math.PI * 2;
      c.rotation.x = 1.42;
      c.position.y = 0.048 * H;
      f.add(c);
    }
    f.scale.setScalar(scale);
    f.position.copy(pos);
    group.add(f);
  };

  const b1 = curve.getPoint(0.62);
  const b1End = b1.clone().add(new THREE.Vector3(-0.13 * H, 0.08 * H, 0.07 * H));
  const sub1 = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([b1, b1End]), 6, 0.007 * H, 6, false),
    woodMat,
  );
  sub1.userData.stemUid = uid;
  group.add(sub1);

  addPersimmon(b1End.clone().add(new THREE.Vector3(0, -0.02 * H, 0)), 0.92, false);
  addPersimmon(curve.getPoint(0.86).clone().add(new THREE.Vector3(0.05 * H, 0, 0.03 * H)), 1.04, true);
  addPersimmon(curve.getPoint(0.98), 0.82, false);
}

function buildGinkgoFoliage(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  // Distinctive fan-shaped bilobed ginkgo leaf BufferGeometry!
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(-0.045 * H, 0.055 * H, -0.056 * H, 0.095 * H);
  shape.quadraticCurveTo(-0.028 * H, 0.115 * H, -0.005 * H, 0.088 * H);
  shape.lineTo(0, 0.072 * H);
  shape.lineTo(0.005 * H, 0.088 * H);
  shape.quadraticCurveTo(0.028 * H, 0.115 * H, 0.056 * H, 0.095 * H);
  shape.quadraticCurveTo(0.045 * H, 0.055 * H, 0, 0);
  const fanGeo = new THREE.ShapeGeometry(shape, 8);

  const goldBright = makeMat(0xdfb44d, 0.64, opacity);
  const goldDeep = makeMat(0xc99935, 0.66, opacity);

  const ts = [0.50, 0.62, 0.72, 0.82, 0.91, 0.98];
  ts.forEach((t, idx) => {
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const leaf = new THREE.Mesh(fanGeo, idx % 2 === 0 ? goldBright : goldDeep);
    leaf.position.copy(p);
    const yaw = idx * 1.55 + 0.4;
    const dir = tan
      .clone()
      .add(new THREE.Vector3(Math.cos(yaw) * 0.72, 0.28, Math.sin(yaw) * 0.58))
      .normalize();
    leaf.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    leaf.scale.setScalar(0.84 + (idx % 3) * 0.14);
    leaf.userData.stemUid = uid;
    group.add(leaf);
  });
}

function buildOrchidFoliage(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const bladeDark = makeMat(0x3d614b, 0.66, opacity);
  const bladeLight = makeMat(0x4e775c, 0.64, opacity);
  const bladeGeo = createCurvedLeafGeometry(0.030 * H, 0.36 * H, 0.15 * H, 0.25);

  const base = curve.getPoint(0.26);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(bladeGeo, i % 2 === 0 ? bladeDark : bladeLight);
    blade.position.copy(base);
    const a = (i - 1.5) * 0.78;
    const dir = new THREE.Vector3(Math.sin(a) * 0.48, 0.88, Math.cos(a) * 0.24).normalize();
    blade.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    blade.scale.setScalar(0.85 + (i % 2) * 0.22);
    blade.userData.stemUid = uid;
    group.add(blade);
  }

  // Two delicate celadon-ivory orchid blooms nodding near the upper stem
  const petalGeo = createCurvedPetalGeometry(0.022 * H, 0.068 * H, 0.012 * H, 0.45);
  const petalMat = makeMat(0xdce5c8, 0.58, opacity);
  const lipMat = makeMat(0xc97b6c, 0.60, opacity);
  [0.84, 0.96].forEach((t, bi) => {
    const fl = new THREE.Group();
    for (let k = 0; k < 5; k++) {
      const p = new THREE.Mesh(petalGeo, k === 0 ? lipMat : petalMat);
      p.rotation.y = (k / 5) * Math.PI * 2;
      p.rotation.x = 1.08;
      fl.add(p);
    }
    fl.position.copy(curve.getPoint(t));
    fl.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(bi === 0 ? -0.25 : 0.2, 0.65, 0.72).normalize(),
    );
    group.add(fl);
  });
}

function buildEucalyptusFoliage(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  H: number,
  opacity: number,
  uid: number,
): void {
  const leafGeo = new THREE.CircleGeometry(0.040 * H, 12);
  const matA = makeMat(0x86a49b, 0.68, opacity);
  const matB = makeMat(0x9eb7ae, 0.66, opacity);

  const pairs = 6;
  for (let i = 0; i < pairs; i++) {
    const t = 0.44 + (i / (pairs - 1)) * 0.52;
    const p = curve.getPoint(t);
    const scale = 1.05 - (i / pairs) * 0.42;
    const rotBase = i * 0.95;

    for (const side of [-1, 1]) {
      const coin = new THREE.Mesh(leafGeo, (i + (side > 0 ? 1 : 0)) % 2 === 0 ? matA : matB);
      const offsetX = Math.cos(rotBase) * side * 0.038 * H * scale;
      const offsetZ = Math.sin(rotBase) * side * 0.038 * H * scale;
      coin.position.set(p.x + offsetX, p.y, p.z + offsetZ);
      coin.rotation.set(0.45 * side, rotBase + Math.PI * 0.25, 0.25 * side);
      coin.scale.setScalar(scale);
      coin.userData.stemUid = uid;
      group.add(coin);
    }
  }
}
