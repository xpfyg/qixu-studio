import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ArrangeCursorVisual, HandSnapVisual } from '../core/handOverlay';
import { soundEngine } from '../core/soundEngine';
import {
  buildFlowerStemGroup,
  CATEGORY_LIMITS,
  disposeGroupResources,
  FLOWER_SPECIES,
  getFlowerSpecies,
  MAX_TOTAL_STEMS,
  type FlowerCategory,
  type PlacedStemData,
  type StemConstraintConfig,
} from './flowerLibrary';
import type {
  DishVerdict,
  HandFrame,
  InteractiveScene,
  SceneHudState,
  Vec2,
} from '../types';

type PotteryTool = 'sculpt' | 'glaze';
export type PotteryStageMode = 'create' | 'arrange' | 'inspect' | 'photo';

interface SculptGrabState {
  side: -1 | 1;
  radialOffset: number;
  lastWorldR: number;
}

interface GlazeSpec {
  id: string;
  name: string;
  hex: number;
  css: string;
}

const GLAZES: GlazeSpec[] = [
  { id: 'cobalt', name: '钴蓝', hex: 0x2c5ea8, css: '#2C5EA8' },
  { id: 'celadon', name: '天青', hex: 0x76b8b0, css: '#76B8B0' },
  { id: 'moonwhite', name: '月白', hex: 0xdce4e2, css: '#DCE4E2' },
  { id: 'obsidian', name: '乌金', hex: 0x3b3538, css: '#3B3538' },
  { id: 'cinnabar', name: '朱砂', hex: 0xc64a32, css: '#C64A32' },
  { id: 'cream', name: '米黄', hex: 0xdeb98a, css: '#DEB98A' },
  { id: 'peacock', name: '孔雀蓝', hex: 0x186c82, css: '#186C82' },
  { id: 'rouge', name: '胭脂红', hex: 0xc4586a, css: '#C4586A' },
];

const RING_COUNT = 28;
const VESSEL_HEIGHT = 2.55;
const VESSEL_BASE_Y = -0.76;
const VESSEL_CENTER_Y = VESSEL_BASE_Y + VESSEL_HEIGHT * 0.5;
const WALL_THICK = 0.085;
/** Warm stoneware raw clay (#D8D0BE) — never clips to harsh white under gallery lighting */
const RAW_CLAY_COLOR = new THREE.Color(0xd8d0be);

/** 8 staggered azimuth slots so up to 8 stems spread gracefully without clumping */
const MOUTH_SLOT_AZIMUTHS = [0.22, -0.78, 1.15, -1.68, 2.18, -2.58, 0.68, -1.24];

/**
 * 器叙 · 器花雅集 — 隔空拉坯陶艺 × 东方瓶花 × 360° 赏器 × 雅集留影笺
 */
export class PotteryStudioScene implements InteractiveScene {
  public readonly id = 'pottery' as const;

  private container: HTMLElement | null = null;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private viewportAspect = 16 / 9;

  private wheelGroup!: THREE.Group;
  private wheelBaseGroup!: THREE.Group;
  private wheelHeadGroup!: THREE.Group;
  private studioEnvGroup!: THREE.Group;
  private floorPlaneMesh!: THREE.Mesh;
  private floorShadowMesh!: THREE.Mesh;
  private vesselContactShadow!: THREE.Mesh;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private galleryFog = new THREE.FogExp2(0x1c2923, 0.048);
  private contactOverlayGroup!: THREE.Group;
  private contactBeadMeshes: THREE.Mesh[] = [];
  private palmShadowMesh!: THREE.Mesh;
  private vesselMesh!: THREE.Mesh;
  private vesselMat!: THREE.MeshPhysicalMaterial;

  // Arrangement group mounted inside wheelGroup (rotates seamlessly with the vase in 360° inspect & photo!)
  private arrangementGroup!: THREE.Group;
  private previewHostGroup!: THREE.Group;
  private previewStemMesh: THREE.Group | null = null;
  private stemMeshes = new Map<number, THREE.Group>();

  // Reusable math helpers
  private readonly raycaster = new THREE.Raycaster();
  private readonly centerPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private readonly tmpNdc = new THREE.Vector2();
  private readonly tmpWorld = new THREE.Vector3();
  private readonly camTargetPos = new THREE.Vector3(0, 2.05, 6.2);
  private readonly camTargetLook = new THREE.Vector3(0, 0.65, 0);
  private readonly camCurrentLook = new THREE.Vector3(0, 0.65, 0);

  // Dynamic vessel profile & glaze state
  private radii: number[] = [];
  private ringColors: THREE.Color[] = [];
  private glazedRings: number[] = [];
  private geometryDirty = true;

  // Stage 1 (Sculpt & Glaze) state
  private handGrabs = new Map<string, SculptGrabState>();
  private handSnaps = new Map<string, HandSnapVisual>();
  private activeTool: PotteryTool = 'sculpt';
  private activeGlaze: GlazeSpec = GLAZES[4]; // 朱砂 default
  private usedGlazes = new Set<string>();

  // Stage 2 (Bottle Floral Arrangement) state
  private activeFlowerCat: FlowerCategory = 'main';
  private placedStems: PlacedStemData[] = [];
  private undoStack: PlacedStemData[][] = [];
  private nextStemUid = 1;
  private heldSpeciesId: string | null = null;
  /** 'drag' = user pinched/pressed card and is dragging to vase; 'carry' = quick-clicked card, click/pinch mouth to place */
  private heldInteractionMode: 'drag' | 'carry' = 'drag';
  private heldPinchWasReleased = false;
  private heldArmTimer = 0;
  private previewNeedsInitialPos = false;
  private previewSnappedSlot: number | null = null;
  private previewSnappedAzimuth = 0.22;

  private hoveredStemUid: number | null = null;
  private draggingStemUid: number | null = null;
  private dragStartPos: Vec2 | null = null;
  private dragInitialStem: PlacedStemData | null = null;
  private dragPullingOut = false;
  private arrangeCursorVisual: ArrangeCursorVisual | null = null;
  private clearConfirmPending = false;
  private clearConfirmTimer = 0;

  // Stage 3 & 4 (360° Inspect & AR Photo) state
  private stageMode: PotteryStageMode = 'create';
  private inspectYaw = 0;
  private inspectPitch = 0.12;
  private inspectVelYaw = 0;
  private inspectVelPitch = 0;
  private inspectDragPos: Vec2 | null = null;
  private inspectDragHandKey: string | null = null;

  private palmAnchor: Vec2 | null = null;
  private photoPalmLocked = false;
  private photoLastPalmWorld: THREE.Vector3 | null = null;
  private photoTargetScale = 0.78;
  private photoScaleManual = false;
  private photoManualRotated = false;
  private photoRotDragPos: Vec2 | null = null;
  private photoRotHandKey: string | null = null;
  private photoZoomStartDist: number | null = null;
  private photoZoomStartScale = 0.78;
  private photoInteractionState: 'idle' | 'palm' | 'rotate' | 'zoom' = 'idle';
  private videoAspectRatio: number | null = null;
  private currentGestureBadge = '🤏 捏合吸附瓶壁拉坯 · ☝️ 伸食指碰触陶身上釉';
  private flashText = '';
  private flashTimer = 0;

  public getActiveGlazeInfo(): { name: string; color: string } {
    return { name: this.activeGlaze.name, color: this.activeGlaze.css };
  }

  public getHandSnaps(): Map<string, HandSnapVisual> {
    return this.handSnaps;
  }

  public getArrangeCursorVisual(): ArrangeCursorVisual | null {
    return this.arrangeCursorVisual;
  }

  public getStageMode(): PotteryStageMode {
    return this.stageMode;
  }

  public getFlowerCount(): number {
    return this.placedStems.length;
  }

  public isClearConfirmPending(): boolean {
    return this.clearConfirmPending;
  }

  public isActivelyDraggingFlower(): boolean {
    return this.heldSpeciesId !== null && this.heldInteractionMode === 'drag';
  }

  public isPhotoPalmLocked(): boolean {
    return this.stageMode === 'photo' && this.photoPalmLocked;
  }

  public getPhotoStatus(): { state: 'idle' | 'palm' | 'rotate' | 'zoom'; scalePct: number } {
    return {
      state: this.photoInteractionState,
      scalePct: Math.round((this.photoTargetScale / 0.78) * 100),
    };
  }

  public adjustPhotoScale(deltaFactor: number): void {
    if (this.stageMode !== 'photo') return;
    this.photoScaleManual = true;
    this.photoTargetScale = Math.max(0.38, Math.min(1.85, this.photoTargetScale * deltaFactor));
  }

  public setVideoAspectRatio(aspect: number | null): void {
    this.videoAspectRatio = aspect && aspect > 0.1 ? aspect : null;
  }

  public mount(container: HTMLElement): void {
    this.container = container;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.viewportAspect = width / Math.max(1, height);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = this.galleryFog;

    // Neutral studio softbox PMREM environment map for soft porcelain glaze reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.42;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(38, this.viewportAspect, 0.1, 90);
    this.syncCameraTargets(true);

    this.setupLights();
    this.buildWheelAndVessel();
    this.applyRawClayBlank();
  }

  public unmount(): void {
    soundEngine.silenceLoops();
    this.clearPreviewStem();
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
    if (this.scene) {
      disposeGroupResources(this.scene);
    }
    if (this.renderer && this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    this.renderer?.dispose();
    this.container = null;
  }

  public resize(width: number, height: number): void {
    if (!this.renderer || !this.camera || width <= 0 || height <= 0) return;
    this.viewportAspect = width / height;
    this.camera.aspect = this.viewportAspect;
    this.camera.updateProjectionMatrix();
    this.syncCameraTargets(true);
    this.renderer.setSize(width, height);
  }

  public getRenderCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public renderNow(): void {
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0xedf0ea, 0.28);
    this.scene.add(ambient);

    // Large soft warm-white gallery key light (#F2E5CD, 1.10, upper-left front ~35°) with tight 2048² soft shadow
    const key = new THREE.DirectionalLight(0xf2e5cd, 1.12);
    key.position.set(-4.2, 6.6, 5.4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1.0;
    key.shadow.camera.far = 22;
    key.shadow.camera.left = -3.8;
    key.shadow.camera.right = 3.8;
    key.shadow.camera.top = 4.6;
    key.shadow.camera.bottom = -3.2;
    key.shadow.bias = -0.00015;
    key.shadow.normalBias = 0.014;
    key.shadow.radius = 4.5;
    this.scene.add(key);

    // Cool celadon-grey fill (#B9C8BD, 0.40) from front-right to lift obsidian/dark glaze silhouettes
    const fill = new THREE.DirectionalLight(0xb9c8bd, 0.40);
    fill.position.set(4.6, 2.8, 3.8);
    this.scene.add(fill);

    // Warm antique-gold rim (#D6BD8D, 0.44) from rear-right carving a single delicate glaze edge
    const rim = new THREE.DirectionalLight(0xd6bd8d, 0.44);
    rim.position.set(3.4, 4.4, -4.8);
    this.scene.add(rim);
  }

  /** Creates a 1024px machined bluestone/blackened-iron wheel head texture with 5 fine lathe grooves & 3 flush bronze screws */
  private createWheelHeadTexture(): THREE.CanvasTexture {
    const size = 1024;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const cx = size * 0.5;
    const cy = size * 0.5;
    const maxR = size * 0.5;

    // Matte dark bluestone / blackened iron (#343B35) with subtle center sheen
    const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, maxR);
    grad.addColorStop(0, '#3B423C');
    grad.addColorStop(0.65, '#343B35');
    grad.addColorStop(1, '#2C322D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 5 crisp, restrained concentric lathe-turned grooves (#586057, subtle 10% lift, NO bright gold!)
    const grooveFracs = [0.32, 0.46, 0.60, 0.74, 0.87];
    for (const f of grooveFracs) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * f, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(88, 96, 87, 0.58)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, maxR * f + 2.2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(24, 29, 25, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // 3 flush dark-bronze countersunk screws near outer rim (darker than wheel head, zero protruding gold studs!)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.45;
      const sx = cx + Math.cos(a) * maxR * 0.89;
      const sy = cy + Math.sin(a) * maxR * 0.89;
      ctx.beginPath();
      ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = '#252925';
      ctx.fill();
      ctx.strokeStyle = 'rgba(88, 96, 87, 0.4)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      // Subtle recessed slot
      ctx.beginPath();
      ctx.moveTo(sx - 5.5, sy - 2);
      ctx.lineTo(sx + 5.5, sy + 2);
      ctx.strokeStyle = '#181B18';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  /** Creates a seamless Gaussian contact shadow alpha texture (exp(-r² / 2σ²), zero hard edge!) */
  private createGaussianShadowTexture(peakAlpha: number): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const sigma = 0.36;
    const twoSigmaSq = 2 * sigma * sigma;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1;
        const ny = (y / (size - 1)) * 2 - 1;
        const r2 = nx * nx + ny * ny;
        const a = r2 >= 1 ? 0 : Math.exp(-r2 / twoSigmaSq) * (1 - r2) * peakAlpha;
        const idx = (y * size + x) * 4;
        data[idx] = 10;
        data[idx + 1] = 15;
        data[idx + 2] = 13;
        data[idx + 3] = Math.round(Math.max(0, Math.min(255, a * 255)));
      }
    }
    ctx.putImageData(img, 0, 0);
    return new THREE.CanvasTexture(c);
  }

  /**
   * Museum-craft precision pottery wheel (D ≈ 1.66, outer wheel head 1.65D => R = 1.37):
   * - Continuous multi-point chamfered LatheGeometry silhouette (no bare cylinders!)
   * - Bluestone/blackened-iron wheel head (#343B35) + 5 concentric lathe grooves + 3 flush countersunk screws
   * - Blackened-bronze under-shoulder (#34322C) + razor-thin muted gold seam (#806E4C)
   * - Sculpted waisted turned-ebony pedestal (#392A20) grounded cleanly on the exhibition floor
   */
  private buildWheelAndVessel(): void {
    const D = 1.66;
    this.wheelBaseGroup = new THREE.Group();
    this.wheelBaseGroup.position.set(0, VESSEL_BASE_Y, 0);

    // 1. Rotating upper assembly (wheel head + blackened-bronze under-shoulder)
    this.wheelHeadGroup = new THREE.Group();

    const headR = (1.65 * D) * 0.5; // ~1.37
    const headH = 0.075 * D; // ~0.125
    const bevel = 0.012 * D; // ~0.02

    // Continuous chamfered wheel head rim profile (strictly bottom-to-top so LatheGeometry normals face OUTWARD!)
    const headSidePts = [
      new THREE.Vector2(headR * 0.72, -headH),
      new THREE.Vector2(headR - bevel, -headH),
      new THREE.Vector2(headR, -(headH - bevel)),
      new THREE.Vector2(headR, -bevel),
      new THREE.Vector2(headR - bevel, 0),
    ];
    const headRimMat = new THREE.MeshStandardMaterial({
      color: 0x343b35,
      roughness: 0.44,
      metalness: 0.08,
    });
    const headRimMesh = new THREE.Mesh(new THREE.LatheGeometry(headSidePts, 64), headRimMat);
    headRimMesh.castShadow = true;
    headRimMesh.receiveShadow = true;
    this.wheelHeadGroup.add(headRimMesh);

    // Machined bluestone top platter with 5 concentric lathe grooves & 3 flush screws
    const headTopTex = this.createWheelHeadTexture();
    const headTopMesh = new THREE.Mesh(
      new THREE.CircleGeometry(headR - bevel, 64),
      new THREE.MeshStandardMaterial({
        map: headTopTex,
        roughness: 0.42,
        metalness: 0.08,
      }),
    );
    headTopMesh.rotation.x = -Math.PI / 2;
    headTopMesh.position.y = 0.001;
    headTopMesh.receiveShadow = true;
    this.wheelHeadGroup.add(headTopMesh);

    // Tight Gaussian contact shadow right under the ceramic foot on the wheel head
    const clayWheelShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(D * 1.15, D * 1.15),
      new THREE.MeshBasicMaterial({
        map: this.createGaussianShadowTexture(0.28),
        transparent: true,
        depthWrite: false,
      }),
    );
    clayWheelShadow.rotation.x = -Math.PI / 2;
    clayWheelShadow.position.y = 0.003;
    this.wheelHeadGroup.add(clayWheelShadow);

    // 2. Blackened-bronze under-shoulder & collar (1.22D diameter, 0.05D height — bottom-to-top winding!)
    const collarR = (1.22 * D) * 0.5;
    const collarH = 0.05 * D;
    const collarPts = [
      new THREE.Vector2(0.56, -headH - collarH),
      new THREE.Vector2(collarR * 0.86, -headH - collarH),
      new THREE.Vector2(collarR, -headH - collarH + 0.014),
      new THREE.Vector2(collarR, -headH - 0.012),
      new THREE.Vector2(collarR * 0.94, -headH),
    ];
    const collarMesh = new THREE.Mesh(
      new THREE.LatheGeometry(collarPts, 56),
      new THREE.MeshStandardMaterial({
        color: 0x34322c,
        roughness: 0.43,
        metalness: 0.30,
      }),
    );
    collarMesh.castShadow = true;
    collarMesh.receiveShadow = true;
    this.wheelHeadGroup.add(collarMesh);

    // Razor-thin muted antique-gold seam line (0.002D, never a loud bright yellow ring!)
    const seamLine = new THREE.Mesh(
      new THREE.TorusGeometry(collarR * 0.97, 0.0038, 8, 64),
      new THREE.MeshStandardMaterial({
        color: 0x806e4c,
        roughness: 0.46,
        metalness: 0.35,
      }),
    );
    seamLine.rotation.x = Math.PI / 2;
    seamLine.position.y = -headH - 0.004;
    this.wheelHeadGroup.add(seamLine);

    this.wheelBaseGroup.add(this.wheelHeadGroup);

    // 3. Sculpted waisted turned-ebony pedestal (bottom-to-top winding so normals face OUTWARD cleanly!)
    const pedTopY = -headH - collarH;
    const pedH = 0.28 * D;
    const rTop = (0.68 * D) * 0.5;
    const rWaist = (0.52 * D) * 0.5;
    const rFoot = (0.88 * D) * 0.5;
    const pedPts: THREE.Vector2[] = [
      new THREE.Vector2(0.01, pedTopY - pedH),
      new THREE.Vector2(rFoot * 0.98, pedTopY - pedH),
      new THREE.Vector2(rFoot, pedTopY - pedH * 0.92),
      new THREE.Vector2(rFoot * 0.88, pedTopY - pedH * 0.82),
      new THREE.Vector2(rWaist * 1.08, pedTopY - pedH * 0.66),
      new THREE.Vector2(rWaist, pedTopY - pedH * 0.48),
      new THREE.Vector2(rWaist * 1.06, pedTopY - pedH * 0.32),
      new THREE.Vector2(rTop * 0.96, pedTopY - pedH * 0.14),
      new THREE.Vector2(rTop, pedTopY),
      new THREE.Vector2(0.01, pedTopY),
    ];
    const pedestalMesh = new THREE.Mesh(
      new THREE.LatheGeometry(pedPts, 56),
      new THREE.MeshStandardMaterial({
        color: 0x392a20,
        roughness: 0.52,
        metalness: 0,
      }),
    );
    pedestalMesh.castShadow = true;
    pedestalMesh.receiveShadow = true;
    this.wheelBaseGroup.add(pedestalMesh);
    this.scene.add(this.wheelBaseGroup);

    // Unified sculpture group (vase + inserted flowers move and rotate as ONE!)
    this.wheelGroup = new THREE.Group();
    this.wheelGroup.position.set(0, VESSEL_CENTER_Y, 0);

    this.vesselMat = new THREE.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.54,
      metalness: 0,
      clearcoat: 0.04,
      clearcoatRoughness: 0.24,
      side: THREE.DoubleSide,
    });
    this.vesselMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.vesselMat);
    this.vesselMesh.position.y = -VESSEL_HEIGHT * 0.5;
    this.vesselMesh.castShadow = true;
    this.vesselMesh.receiveShadow = true;
    this.wheelGroup.add(this.vesselMesh);

    this.arrangementGroup = new THREE.Group();
    this.arrangementGroup.position.y = -VESSEL_HEIGHT * 0.5;
    this.wheelGroup.add(this.arrangementGroup);

    this.previewHostGroup = new THREE.Group();
    this.previewHostGroup.position.y = -VESSEL_HEIGHT * 0.5;
    this.wheelGroup.add(this.previewHostGroup);

    // Soft grounded contact shadow disc right beneath ceramic foot when resting on user's palm in AR photo mode
    this.palmShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 1.75),
      new THREE.MeshBasicMaterial({
        map: this.createGaussianShadowTexture(0.46),
        transparent: true,
        depthWrite: false,
      }),
    );
    this.palmShadowMesh.rotation.x = -Math.PI / 2;
    this.palmShadowMesh.position.y = -VESSEL_HEIGHT * 0.5 - 0.015;
    this.palmShadowMesh.visible = false;
    this.wheelGroup.add(this.palmShadowMesh);

    this.scene.add(this.wheelGroup);

    // Continuous museum exhibition ground plane (80x80 — edges ALWAYS outside camera frustum, seamlessly fogged into wall!)
    this.buildStudioEnvironment(VESSEL_BASE_Y + pedTopY - pedH);

    // Non-rotating 3D tactile contact beads ONLY (no ring!)
    this.contactOverlayGroup = new THREE.Group();
    this.contactOverlayGroup.position.set(0, VESSEL_BASE_Y, 0);
    this.contactBeadMeshes = [];
    for (let i = 0; i < 2; i++) {
      const bead = new THREE.Mesh(
        new THREE.SphereGeometry(0.052, 18, 18),
        new THREE.MeshBasicMaterial({
          color: 0xffe08a,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      bead.visible = false;
      this.contactOverlayGroup.add(bead);
      this.contactBeadMeshes.push(bead);
    }
    this.scene.add(this.contactOverlayGroup);
  }

  /**
   * Continuous museum exhibition floor (PlaneGeometry 80x80) that receives real soft shadows
   * and fades invisibly into the #1C2923 gallery wall fog with ZERO floating board edge!
   */
  private buildStudioEnvironment(wheelFloorY: number): void {
    this.studioEnvGroup = new THREE.Group();
    this.studioEnvGroup.position.y = wheelFloorY;

    // 1. Seamless infinite gallery floor (#212923, soft far radial dissolve so horizon melts invisibly into wall!)
    const farFadeCanvas = document.createElement('canvas');
    farFadeCanvas.width = 256;
    farFadeCanvas.height = 256;
    const fctx = farFadeCanvas.getContext('2d')!;
    const fgrad = fctx.createRadialGradient(128, 128, 14, 128, 128, 118);
    fgrad.addColorStop(0, 'rgba(255,255,255,0.72)');
    fgrad.addColorStop(0.28, 'rgba(255,255,255,0.44)');
    fgrad.addColorStop(0.62, 'rgba(255,255,255,0.12)');
    fgrad.addColorStop(1, 'rgba(255,255,255,0)');
    fctx.fillStyle = fgrad;
    fctx.fillRect(0, 0, 256, 256);
    const farFadeTex = new THREE.CanvasTexture(farFadeCanvas);

    this.floorPlaneMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshStandardMaterial({
        color: 0x212923,
        alphaMap: farFadeTex,
        transparent: true,
        roughness: 0.88,
        metalness: 0,
        depthWrite: false,
      }),
    );
    this.floorPlaneMesh.rotation.x = -Math.PI / 2;
    this.floorPlaneMesh.receiveShadow = true;
    this.studioEnvGroup.add(this.floorPlaneMesh);

    // 2. Crisp transparent ShadowMaterial layer right on top for true soft directional cast shadows
    this.floorShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(40, 40),
      new THREE.ShadowMaterial({ opacity: 0.24, color: 0x0b110e }),
    );
    this.floorShadowMesh.rotation.x = -Math.PI / 2;
    this.floorShadowMesh.position.y = 0.002;
    this.floorShadowMesh.receiveShadow = true;
    this.studioEnvGroup.add(this.floorShadowMesh);

    // 3. Soft Gaussian contact shadow directly beneath the ceramic / pedestal foot (peak alpha 0.16, zero visible edge!)
    this.vesselContactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 2.15),
      new THREE.MeshBasicMaterial({
        map: this.createGaussianShadowTexture(0.18),
        transparent: true,
        depthWrite: false,
      }),
    );
    this.vesselContactShadow.rotation.x = -Math.PI / 2;
    this.vesselContactShadow.position.y = 0.004;
    this.studioEnvGroup.add(this.vesselContactShadow);

    this.scene.add(this.studioEnvGroup);
  }

  private applyRawClayBlank(): void {
    this.radii = [];
    this.ringColors = [];
    this.glazedRings = [];
    this.usedGlazes.clear();

    for (let i = 0; i < RING_COUNT; i++) {
      const t = i / (RING_COUNT - 1);
      const r = 0.68 + Math.sin(t * Math.PI) * 0.24 - Math.pow(t, 2.2) * 0.08;
      this.radii.push(Math.max(0.32, Math.min(1.42, r)));
      this.ringColors.push(RAW_CLAY_COLOR.clone());
      this.glazedRings.push(0);
    }
    this.geometryDirty = true;
    this.rebuildVesselGeometry();
    this.rebuildAllFlowerMeshes();
  }

  private rebuildVesselGeometry(): void {
    if (!this.geometryDirty) return;
    this.geometryDirty = false;

    const profile: { r: number; y: number; color: THREE.Color }[] = [];
    profile.push({ r: 0.001, y: 0, color: this.ringColors[0] });
    for (let i = 0; i < RING_COUNT; i++) {
      const t = i / (RING_COUNT - 1);
      profile.push({ r: this.radii[i], y: t * VESSEL_HEIGHT, color: this.ringColors[i] });
    }
    const topR = this.radii[RING_COUNT - 1];
    profile.push({ r: Math.max(0.18, topR - WALL_THICK * 0.5), y: VESSEL_HEIGHT + 0.03, color: RAW_CLAY_COLOR });
    for (let i = RING_COUNT - 1; i >= 2; i -= 2) {
      const t = i / (RING_COUNT - 1);
      profile.push({
        r: Math.max(0.14, this.radii[i] - WALL_THICK),
        y: t * VESSEL_HEIGHT,
        color: new THREE.Color(0xcab9a4),
      });
    }
    profile.push({ r: 0.001, y: 0.14, color: new THREE.Color(0x9a8976) });

    const pts = profile.map((p) => new THREE.Vector2(p.r, p.y));
    const geo = new THREE.LatheGeometry(pts, 56);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const ringCountTotal = profile.length;
    for (let v = 0; v < posAttr.count; v++) {
      const c = profile[v % ringCountTotal].color;
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    this.vesselMesh.geometry.dispose();
    this.vesselMesh.geometry = geo;

    const glazedRatio = this.glazedRings.reduce((a, b) => a + b, 0) / RING_COUNT;
    // Stoneware raw clay (roughness 0.54, clearcoat 0.04) -> satin Song porcelain glaze (0.27, clearcoat 0.18)
    this.vesselMat.roughness = 0.54 - glazedRatio * 0.27;
    this.vesselMat.metalness = 0;
    this.vesselMat.clearcoat = 0.04 + glazedRatio * 0.14;
    this.vesselMat.clearcoatRoughness = 0.24;
  }

  private getConstraintConfig(): StemConstraintConfig {
    const topR = Math.max(0.24, this.radii[RING_COUNT - 1] - WALL_THICK);
    return {
      vesselHeight: VESSEL_HEIGHT,
      mouthY: VESSEL_HEIGHT,
      topR,
      innerRadiusAtY: (yLocal: number) => Math.max(0.14, this.sampleRadiusAtLocalY(yLocal) - WALL_THICK),
    };
  }

  /**
   * Computes rotation-invariant vertical bounds & radius of vase + all flowers
   * so camera framing stays rock-solid during 360° rotation with zero focal jumping!
   */
  private computeCompositeMetrics(): { minY: number; maxY: number; maxR: number } {
    const minY = 0;
    let maxY = VESSEL_HEIGHT + 0.06;
    let maxR = Math.max(...this.radii, 0.9);

    if (this.stageMode === 'arrange') {
      // Reserve vertical headroom for tall stems (~0.95H) even before the first tall stem is placed
      maxY = Math.max(maxY, VESSEL_HEIGHT * 1.98);
      maxR = Math.max(maxR, 1.55);
    }

    for (const s of this.placedStems) {
      const sp = getFlowerSpecies(s.speciesId);
      const stemTop = VESSEL_HEIGHT + sp.outHeightRatio * VESSEL_HEIGHT + s.heightOffset + 0.22 * VESSEL_HEIGHT;
      if (stemTop > maxY) maxY = stemTop;
      const reach = 0.58 * this.radii[RING_COUNT - 1] + sp.outHeightRatio * VESSEL_HEIGHT * 0.52 + sp.archRatio * VESSEL_HEIGHT;
      if (reach > maxR) maxR = reach;
    }

    return { minY, maxY, maxR };
  }

  public getActiveFlashToast(): string | null {
    return this.flashTimer > 0 ? this.flashText : null;
  }

  /** Computes ideal camera distance & lookAt so pottery sits slightly smaller & higher above bottom-center PiP */
  private syncCameraTargets(immediate = false): void {
    const aspect = Math.max(0.45, this.viewportAspect);
    const portraitBoost = aspect < 0.85 ? (0.85 - aspect) * 5.2 : 0;

    if (this.stageMode === 'create') {
      // Scale wheel+clay to ~86% & lift cleanly upward so >=36px breathing room sits above the 190px bottom PiP!
      this.camTargetPos.set(0, 1.56 + portraitBoost * 0.35, 9.05 + portraitBoost);
      this.camTargetLook.set(0, -0.52, 0);
    } else if (this.stageMode === 'photo') {
      // Polaroid / 留影笺 photo mode: no bottom PiP -> center & fill frame cleanly!
      const { minY, maxY, maxR } = this.computeCompositeMetrics();
      const totalH = maxY - minY;
      const centerWorldY = VESSEL_BASE_Y + (minY + maxY) * 0.5;
      const vFovRad = (this.camera.fov * Math.PI) / 180;
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * aspect);
      const distV = (totalH * 0.5) / Math.tan(vFovRad * 0.5) / 0.66;
      const distH = maxR / Math.tan(hFovRad * 0.5) / 0.72;
      const dist = Math.max(6.8, Math.min(13.8, Math.max(distV, distH) + 0.7 + portraitBoost * 0.7));
      this.camTargetLook.set(0, centerWorldY - totalH * 0.04, 0);
      this.camTargetPos.set(0, centerWorldY + 0.45, dist);
    } else {
      // Stage 2 (瓶花) & Stage 3 (赏器): center sculpture at y≈41-43% with generous clearance from step bar & bottom PiP!
      const { minY, maxY, maxR } = this.computeCompositeMetrics();
      const totalH = maxY - minY;
      const centerLocalY = (minY + maxY) * 0.5;
      const centerWorldY = VESSEL_BASE_Y + centerLocalY;

      const vFovRad = (this.camera.fov * Math.PI) / 180;
      const hFovRad = 2 * Math.atan(Math.tan(vFovRad * 0.5) * aspect);

      const verticalFill = this.stageMode === 'arrange' ? 0.53 : 0.55;
      const horizFill = this.stageMode === 'arrange' ? 0.56 : 0.64;
      const distV = (totalH * 0.5) / Math.tan(vFovRad * 0.5) / verticalFill;
      const distH = maxR / Math.tan(hFovRad * 0.5) / horizFill;
      const dist = Math.max(8.2, Math.min(15.6, Math.max(distV, distH) + 0.95 + portraitBoost * 0.75));

      const upwardVisualLift = totalH * 0.24;
      const desktopRightDockOffset = this.stageMode === 'arrange' && aspect > 1.1 ? 0.34 : 0;

      this.camTargetLook.set(desktopRightDockOffset, centerWorldY - upwardVisualLift, 0);
      this.camTargetPos.set(
        desktopRightDockOffset,
        centerWorldY + (this.stageMode === 'arrange' ? 0.42 : 0.32),
        dist,
      );
    }

    if (immediate && this.camera) {
      this.camera.position.copy(this.camTargetPos);
      this.camCurrentLook.copy(this.camTargetLook);
      this.camera.lookAt(this.camCurrentLook);
    }
  }

  private screenToVesselPlane(nx: number, ny: number): { wx: number; wy: number; yLocal: number } | null {
    this.tmpNdc.set(nx * 2 - 1, 1 - ny * 2);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    const hit = this.raycaster.ray.intersectPlane(this.centerPlane, this.tmpWorld);
    if (!hit) return null;
    const yLocal = hit.y - VESSEL_BASE_Y;
    return { wx: hit.x, wy: hit.y, yLocal };
  }

  private sampleRadiusAtLocalY(yLocal: number): number {
    const clampedY = Math.max(0.08, Math.min(VESSEL_HEIGHT - 0.04, yLocal));
    const idxF = (clampedY / VESSEL_HEIGHT) * (RING_COUNT - 1);
    const i0 = Math.max(0, Math.min(RING_COUNT - 1, Math.floor(idxF)));
    const i1 = Math.max(0, Math.min(RING_COUNT - 1, Math.ceil(idxF)));
    const frac = idxF - i0;
    return this.radii[i0] * (1 - frac) + this.radii[i1] * frac;
  }

  private computeClayEdgePoint(
    yLocal: number,
    side: -1 | 1,
  ): { edgePos: Vec2; worldX: number; worldZ: number; yClamped: number; r: number } {
    const yClamped = Math.max(0.12, Math.min(VESSEL_HEIGHT - 0.06, yLocal));
    const r = this.sampleRadiusAtLocalY(yClamped);
    const camDist = Math.max(2.5, this.camera.position.z);
    const ratio = Math.min(0.95, r / camDist);
    const worldX = side * r * Math.sqrt(Math.max(0.04, 1 - ratio * ratio));
    const worldZ = r * ratio;

    this.tmpWorld.set(worldX, VESSEL_BASE_Y + yClamped, worldZ);
    this.tmpWorld.project(this.camera);
    return {
      edgePos: { x: (this.tmpWorld.x + 1) * 0.5, y: (1 - this.tmpWorld.y) * 0.5 },
      worldX,
      worldZ,
      yClamped,
      r,
    };
  }

  private getMouthScreenPos(): Vec2 {
    this.tmpWorld.set(0, VESSEL_BASE_Y + VESSEL_HEIGHT, 0);
    this.tmpWorld.project(this.camera);
    return {
      x: (this.tmpWorld.x + 1) * 0.5,
      y: (1 - this.tmpWorld.y) * 0.5,
    };
  }

  private sculptAtWorld(yLocal: number, targetR: number, dt: number): -1 | 0 | 1 {
    const clampedY = Math.max(0.12, Math.min(VESSEL_HEIGHT - 0.05, yLocal));
    const centerIdx = Math.max(1, Math.min(RING_COUNT - 1, Math.round((clampedY / VESSEL_HEIGHT) * (RING_COUNT - 1))));
    const clampedTargetR = Math.max(0.3, Math.min(1.42, targetR));
    const diffAtCenter = clampedTargetR - this.radii[centerIdx];

    const brushHalf = 4.6;
    const maxStepPerSec = 0.34;
    const maxDelta = maxStepPerSec * dt;
    const pullRate = Math.min(0.22, dt * 1.45);

    for (let i = 1; i < RING_COUNT; i++) {
      const d = Math.abs(i - centerIdx);
      if (d <= brushHalf) {
        const w = Math.cos((d / brushHalf) * (Math.PI * 0.5));
        const falloff = w * w;
        const desiredDelta = (clampedTargetR - this.radii[i]) * falloff * pullRate;
        const clampedDelta = Math.max(-maxDelta * falloff, Math.min(maxDelta * falloff, desiredDelta));
        this.radii[i] = Math.max(0.3, Math.min(1.42, this.radii[i] + clampedDelta));
      }
    }

    for (let i = 1; i < RING_COUNT - 1; i++) {
      this.radii[i] = this.radii[i] * 0.96 + (this.radii[i - 1] + this.radii[i + 1]) * 0.02;
    }

    this.geometryDirty = true;
    if (diffAtCenter > 0.045) return 1;
    if (diffAtCenter < -0.045) return -1;
    return 0;
  }

  private applyGlazeAtWorldY(yLocal: number, dt: number): void {
    const clampedY = Math.max(0.06, Math.min(VESSEL_HEIGHT - 0.04, yLocal));
    const centerIdx = Math.max(0, Math.min(RING_COUNT - 1, Math.round((clampedY / VESSEL_HEIGHT) * (RING_COUNT - 1))));
    const glazeColor = new THREE.Color(this.activeGlaze.hex);

    // Slow, tactile layered ceramic glazing (~4x gentler so user can paint soft kiln gradients!)
    const brushHalf = 3.6;
    const rate = Math.min(0.06, dt * 0.42);
    for (let i = 0; i < RING_COUNT; i++) {
      const d = Math.abs(i - centerIdx);
      if (d <= brushHalf) {
        const w = Math.cos((d / brushHalf) * (Math.PI * 0.5));
        const blend = w * w * rate;
        this.ringColors[i].lerp(glazeColor, blend);
        this.glazedRings[i] = Math.min(1, this.glazedRings[i] + blend * 1.15);
      }
    }

    this.usedGlazes.add(this.activeGlaze.name);
    this.geometryDirty = true;
  }

  // =========================================================================
  // Stage 2: Floral Arrangement Mechanics
  // =========================================================================

  private pushUndoSnapshot(): void {
    this.undoStack.push(this.placedStems.map((s) => ({ ...s, settleTime: 0.65 })));
    if (this.undoStack.length > 25) this.undoStack.shift();
  }

  private rebuildAllFlowerMeshes(): void {
    for (const grp of this.stemMeshes.values()) {
      this.arrangementGroup.remove(grp);
      disposeGroupResources(grp);
    }
    this.stemMeshes.clear();

    const cfg = this.getConstraintConfig();
    for (const stem of this.placedStems) {
      const grp = buildFlowerStemGroup(stem, cfg, 1);
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      this.arrangementGroup.add(grp);
      this.stemMeshes.set(stem.uid, grp);
    }
    this.syncCameraTargets(false);
  }

  private rebuildSingleFlowerMesh(stem: PlacedStemData): void {
    const prev = this.stemMeshes.get(stem.uid);
    if (prev) {
      this.arrangementGroup.remove(prev);
      disposeGroupResources(prev);
    }
    const grp = buildFlowerStemGroup(stem, this.getConstraintConfig(), 1);
    grp.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    this.arrangementGroup.add(grp);
    this.stemMeshes.set(stem.uid, grp);
  }

  private clearPreviewStem(): void {
    if (this.previewStemMesh) {
      this.previewHostGroup.remove(this.previewStemMesh);
      disposeGroupResources(this.previewStemMesh);
      this.previewStemMesh = null;
    }
  }

  public cancelHeldFlower(): void {
    this.heldSpeciesId = null;
    this.previewSnappedSlot = null;
    this.clearPreviewStem();
  }

  private getCategoryCount(cat: FlowerCategory): number {
    return this.placedStems.filter((s) => getFlowerSpecies(s.speciesId).category === cat).length;
  }

  private hasSpeciesPlaced(speciesId: string): boolean {
    return this.placedStems.some((s) => s.speciesId === speciesId);
  }

  private canAddSpecies(speciesId: string): { ok: boolean; reason?: string } {
    if (this.placedStems.length >= MAX_TOTAL_STEMS) {
      return { ok: false, reason: `已达 ${MAX_TOTAL_STEMS} 枝上限，留白更雅致～` };
    }
    if (this.hasSpeciesPlaced(speciesId)) {
      return { ok: false, reason: `「${getFlowerSpecies(speciesId).name}」已插满 (1/1)` };
    }
    const sp = getFlowerSpecies(speciesId);
    if (this.getCategoryCount(sp.category) >= CATEGORY_LIMITS[sp.category]) {
      return { ok: false, reason: `${sp.categoryLabel}最多插 ${CATEGORY_LIMITS[sp.category]} 枝` };
    }
    return { ok: true };
  }

  private pickNearestOpenSlot(hintWx: number): { slotIndex: number; azimuth: number } | null {
    const usedSlots = new Set(this.placedStems.map((s) => s.slotIndex));
    const openSlots: number[] = [];
    for (let i = 0; i < MOUTH_SLOT_AZIMUTHS.length; i++) {
      if (!usedSlots.has(i)) openSlots.push(i);
    }
    if (openSlots.length === 0) return null;

    // Prefer left or right side matching where user brings the flower!
    let bestSlot = openSlots[0];
    let bestScore = Infinity;
    for (const idx of openSlots) {
      const az = MOUTH_SLOT_AZIMUTHS[idx];
      const slotX = Math.cos(az);
      const targetSide = Math.max(-1, Math.min(1, hintWx * 1.1));
      const score = Math.abs(slotX - targetSide);
      if (score < bestScore) {
        bestScore = score;
        bestSlot = idx;
      }
    }
    return { slotIndex: bestSlot, azimuth: MOUTH_SLOT_AZIMUTHS[bestSlot] };
  }

  public startFlowerDrag(speciesId: string, viaDrag = true): void {
    const check = this.canAddSpecies(speciesId);
    if (!check.ok) {
      this.flash(check.reason ?? '已达花材上限');
      return;
    }

    this.clearConfirmPending = false;
    this.heldSpeciesId = speciesId;
    this.heldInteractionMode = viaDrag ? 'drag' : 'carry';
    this.heldPinchWasReleased = !viaDrag;
    this.heldArmTimer = viaDrag ? 0.06 : 0.18;
    this.previewNeedsInitialPos = true;
    const defaultSlot = this.pickNearestOpenSlot(0.5);
    this.previewSnappedSlot = null;
    this.rebuildPreviewStem(speciesId, defaultSlot?.slotIndex ?? 0, defaultSlot?.azimuth ?? MOUTH_SLOT_AZIMUTHS[0]);
    soundEngine.playDrip();
    this.flash(`🌿 捏住「${getFlowerSpecies(speciesId).name}」拖入瓶口松手即可插花`);
  }

  private rebuildPreviewStem(speciesId: string, slotIndex: number, azimuth: number): void {
    this.clearPreviewStem();
    const dummy: PlacedStemData = {
      uid: -1,
      speciesId,
      slotIndex,
      azimuth,
      heightOffset: 0,
      tiltOffset: 0,
      twistAngle: slotIndex * 0.85,
      settleTime: 0.65,
    };
    this.previewStemMesh = buildFlowerStemGroup(dummy, this.getConstraintConfig(), 0.55);
    this.previewHostGroup.add(this.previewStemMesh);
  }

  private commitHeldFlower(slotIndex: number, azimuth: number): void {
    if (!this.heldSpeciesId) return;
    const sp = getFlowerSpecies(this.heldSpeciesId);
    this.pushUndoSnapshot();

    // Capture current free-drag preview position so the flower smoothly glides/snaps into the mouth on release!
    const releaseOffset = this.previewStemMesh
      ? {
          x: this.previewStemMesh.position.x,
          y: this.previewStemMesh.position.y,
          z: this.previewStemMesh.position.z,
        }
      : { x: 0, y: 0.25, z: 0.15 };

    const newStem: PlacedStemData = {
      uid: this.nextStemUid++,
      speciesId: this.heldSpeciesId,
      slotIndex,
      azimuth,
      heightOffset: 0,
      tiltOffset: 0,
      twistAngle: slotIndex * 0.85 + 0.3,
      settleTime: 0,
      dropOffset: releaseOffset,
      dropElapsed: 0,
    };
    this.placedStems.push(newStem);
    this.heldSpeciesId = null;
    this.clearPreviewStem();
    this.rebuildSingleFlowerMesh(newStem);
    // Start mesh at the exact release position for silky snap-in glide!
    const grp = this.stemMeshes.get(newStem.uid);
    if (grp) {
      grp.position.set(releaseOffset.x, releaseOffset.y, releaseOffset.z);
    }
    this.syncCameraTargets(false);
    soundEngine.playSuccessChime();
    this.flash(`✨ 已插入「${sp.name}」· 捏住枝干可微调方向与高低`);
  }

  public undoArrangement(): void {
    this.cancelHeldFlower();
    this.clearConfirmPending = false;
    const prev = this.undoStack.pop();
    if (!prev) {
      this.flash('暂无可撤回的插花操作');
      return;
    }
    this.placedStems = prev;
    this.rebuildAllFlowerMeshes();
    soundEngine.playDrip();
    this.flash('↶ 已撤回上一步花枝操作');
  }

  public requestClearFlowers(): void {
    this.cancelHeldFlower();
    if (this.placedStems.length === 0) {
      this.flash('瓶中暂无花枝');
      return;
    }
    if (!this.clearConfirmPending) {
      this.clearConfirmPending = true;
      this.clearConfirmTimer = 4.0;
      this.flash('⚠️ 再次点击「确认清空」将清空全部花枝');
      return;
    }
    this.pushUndoSnapshot();
    this.placedStems = [];
    this.clearConfirmPending = false;
    this.rebuildAllFlowerMeshes();
    soundEngine.playDrip();
    this.flash('已清空全部花枝，可点击撤回恢复');
  }

  // =========================================================================
  // Stage Transitions & Public Controls
  // =========================================================================

  private flash(text: string): void {
    this.flashText = text;
    this.flashTimer = 2.0;
  }

  public setStageMode(mode: PotteryStageMode, palmAnchor?: Vec2 | null): void {
    const prevMode = this.stageMode;
    this.stageMode = mode;
    this.palmAnchor = palmAnchor ?? null;

    this.wheelBaseGroup.visible = mode === 'create';
    this.contactOverlayGroup.visible = mode === 'create';
    this.studioEnvGroup.visible = mode !== 'photo';
    this.scene.fog = mode === 'photo' ? null : this.galleryFog;
    // Ground floor seats directly beneath the wheel foot in Stage 1, or directly beneath the ceramic foot in Stages 2 & 3!
    const wheelFootY = VESSEL_BASE_Y - 1.66 * (0.075 + 0.05 + 0.28);
    this.studioEnvGroup.position.y = mode === 'create' ? wheelFootY : VESSEL_BASE_Y;
    (this.vesselContactShadow.material as THREE.MeshBasicMaterial).opacity = 1;
    (this.floorShadowMesh.material as THREE.ShadowMaterial).opacity = 0.24;
    this.arrangementGroup.visible = mode !== 'create';
    this.palmShadowMesh.visible = false;
    this.photoPalmLocked = false;
    this.photoRotDragPos = null;
    this.photoRotHandKey = null;
    this.photoZoomStartDist = null;
    this.photoInteractionState = 'idle';
    if (mode !== 'photo') {
      this.photoLastPalmWorld = null;
      this.photoScaleManual = false;
      this.photoManualRotated = false;
      this.wheelGroup.rotation.z = 0;
    }

    this.handGrabs.clear();
    this.handSnaps.clear();
    this.cancelHeldFlower();
    this.draggingStemUid = null;
    this.hoveredStemUid = null;
    this.arrangeCursorVisual = null;
    this.clearConfirmPending = false;
    this.inspectDragPos = null;
    this.inspectDragHandKey = null;

    if (mode === 'create') {
      this.wheelGroup.position.set(0, VESSEL_CENTER_Y, 0);
      this.wheelGroup.rotation.set(0, this.wheelGroup.rotation.y, 0);
      this.wheelGroup.scale.setScalar(1);
    } else if (mode === 'arrange') {
      // Re-fit existing stems to the latest sculpted rim & inner wall profile!
      this.rebuildAllFlowerMeshes();
      this.wheelGroup.position.set(0, VESSEL_CENTER_Y, 0);
      this.wheelGroup.rotation.set(0, 0, 0);
      this.wheelGroup.scale.setScalar(1);
      if (prevMode === 'create') {
        soundEngine.playSuccessChime();
        this.flash('🌿 陶器烧成入瓶！选右侧花材移至瓶口即可插花');
      }
    } else if (mode === 'inspect') {
      this.rebuildAllFlowerMeshes();
      this.inspectYaw = prevMode === 'photo' ? this.inspectYaw : 0;
      this.inspectPitch = 0.1;
      this.inspectVelYaw = 0;
      this.inspectVelPitch = 0;
      if (prevMode !== 'photo') soundEngine.playSuccessChime();
    }

    this.syncCameraTargets(false);
  }

  public resetInspectRotation(): void {
    this.inspectYaw = 0;
    this.inspectPitch = 0.1;
    this.inspectVelYaw = 0;
    this.inspectVelPitch = 0;
  }

  public setPhotoMode(active: boolean, palmAnchor?: Vec2 | null): void {
    this.setStageMode(active ? 'photo' : 'create', palmAnchor);
  }

  public reset(): void {
    this.setStageMode('create');
    this.placedStems = [];
    this.undoStack = [];
    this.applyRawClayBlank();
    this.flash('已重放一团新素坯！捏合贴壁拉坯，伸食指触碰陶身上釉～');
  }

  public handleSubMode(id: string): void {
    if (this.stageMode === 'arrange') {
      if (id === 'main' || id === 'branch' || id === 'leaf') {
        this.activeFlowerCat = id;
      }
      return;
    }
    if (id === 'sculpt' || id === 'glaze') {
      this.activeTool = id;
      this.flash(id === 'sculpt' ? '🤏 拉坯模式：捏合自动吸附瓶壁推拉塑形' : `☝️ 上釉模式：触碰陶身晕染「${this.activeGlaze.name}」`);
    }
  }

  public handleDockAction(id: string): void {
    soundEngine.unlock();
    if (this.stageMode === 'arrange') {
      const sp = FLOWER_SPECIES.find((f) => f.id === id);
      if (sp) {
        // Avoid double-firing if pointerdown already started dragging this exact species
        if (this.heldSpeciesId !== sp.id) {
          this.startFlowerDrag(sp.id, false);
        }
      }
      return;
    }

    const glaze = GLAZES.find((g) => g.id === id);
    if (glaze) {
      this.activeGlaze = glaze;
      this.activeTool = 'glaze';
      soundEngine.playDrip();
      this.flash(`🎨 已选釉色「${glaze.name}」· 伸出食指(☝️)碰触陶器即可上色！`);
    }
  }

  // =========================================================================
  // Per-Frame Update Loop
  // =========================================================================

  public update(dt: number, frame: HandFrame, elapsed: number): void {
    const safeDt = Math.min(0.05, dt);
    if (this.flashTimer > 0) this.flashTimer -= safeDt;
    if (this.clearConfirmPending) {
      this.clearConfirmTimer -= safeDt;
      if (this.clearConfirmTimer <= 0) this.clearConfirmPending = false;
    }

    // Smooth camera framing transition across stages
    const camLerp = Math.min(1, safeDt * 6.5);
    this.camera.position.lerp(this.camTargetPos, camLerp);
    this.camCurrentLook.lerp(this.camTargetLook, camLerp);
    this.camera.lookAt(this.camCurrentLook);

    // Update smooth release-to-mouth glide (200ms cubic ease-out) + single damped settle sway (~650ms)
    for (const stem of this.placedStems) {
      const grp = this.stemMeshes.get(stem.uid);
      if (!grp) continue;

      if (stem.dropOffset && stem.dropElapsed !== undefined && stem.dropElapsed < 0.2) {
        stem.dropElapsed = Math.min(0.2, stem.dropElapsed + safeDt);
        const u = 1 - stem.dropElapsed / 0.2;
        const ease = u * u * u;
        grp.position.set(
          stem.dropOffset.x * ease,
          stem.dropOffset.y * ease,
          stem.dropOffset.z * ease,
        );
        if (stem.dropElapsed >= 0.2) {
          grp.position.set(0, 0, 0);
          stem.dropOffset = undefined;
        }
      }

      if (stem.settleTime < 0.65) {
        stem.settleTime = Math.min(0.65, stem.settleTime + safeDt);
        const p = stem.settleTime / 0.65;
        const sway = p < 1 ? Math.sin(p * Math.PI * 2.2) * (1 - p) * (1 - p) * 0.042 : 0;
        grp.rotation.z = sway;
      }
    }

    if (this.stageMode === 'arrange') {
      this.updateArrangeMode(safeDt, frame);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.stageMode === 'inspect') {
      this.updateInspectMode(safeDt, frame);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.stageMode === 'photo') {
      this.updatePhotoMode(safeDt, frame, elapsed);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.updateCreateMode(safeDt, frame);
    this.rebuildVesselGeometry();
    this.renderer.render(this.scene, this.camera);
  }

  private updateCreateMode(safeDt: number, frame: HandFrame): void {
    this.wheelGroup.rotation.y += safeDt * 1.1;
    this.wheelHeadGroup.rotation.y += safeDt * 1.1;

    this.handSnaps.clear();
    for (const m of this.contactBeadMeshes) m.visible = false;

    const seenKeys = new Set<string>();
    let markerSlot = 0;
    let badge = '';

    for (const hand of frame.hands) {
      const handKey = `${hand.handedness}-${hand.id}`;
      seenKeys.add(handKey);

      const wantsSculpt = !hand.isVirtual
        ? hand.isPinching
        : hand.isPinching && this.activeTool === 'sculpt';
      const wantsGlaze = !hand.isVirtual
        ? hand.gesture === 'point'
        : hand.isPinching && this.activeTool === 'glaze';

      const rawPt = !hand.isVirtual && hand.gesture === 'point' ? hand.indexTip : hand.pinchPoint;
      const worldHit = this.screenToVesselPlane(rawPt.x, rawPt.y);

      if (!wantsSculpt) {
        this.handGrabs.delete(handKey);
      }

      if (!worldHit) continue;

      const inVerticalBand = worldHit.yLocal >= -0.25 && worldHit.yLocal <= VESSEL_HEIGHT + 0.35;
      const inHorizBand = Math.abs(worldHit.wx) <= 2.35;

      if (wantsSculpt) {
        let grab = this.handGrabs.get(handKey);
        if (!grab && inVerticalBand && inHorizBand) {
          const side: -1 | 1 =
            !hand.isVirtual && Math.abs(worldHit.wx) < 0.16
              ? hand.handedness === 'Left'
                ? -1
                : 1
              : worldHit.wx < 0
                ? -1
                : 1;
          const curR = this.sampleRadiusAtLocalY(worldHit.yLocal);
          const initialOffset = Math.max(-1.1, Math.min(1.35, Math.abs(worldHit.wx) - curR));
          grab = { side, radialOffset: initialOffset, lastWorldR: curR };
          this.handGrabs.set(handKey, grab);
        }

        if (grab) {
          const signedOutward = worldHit.wx * grab.side;
          const targetR = signedOutward - grab.radialOffset;
          const pullDir = this.sculptAtWorld(worldHit.yLocal, targetR, safeDt);

          const curR = this.sampleRadiusAtLocalY(worldHit.yLocal);
          if (Math.abs(signedOutward - curR) < Math.abs(grab.radialOffset)) {
            grab.radialOffset += (signedOutward - curR - grab.radialOffset) * Math.min(1, safeDt * 2.5);
          }

          const edge = this.computeClayEdgePoint(worldHit.yLocal, grab.side);
          this.handSnaps.set(handKey, {
            handKey,
            snapped: true,
            magneticPreview: false,
            edgePos: edge.edgePos,
            rawPos: rawPt,
            side: grab.side,
            mode: 'sculpt',
            pullDir,
          });

          if (markerSlot < this.contactBeadMeshes.length) {
            const bead = this.contactBeadMeshes[markerSlot];
            bead.visible = true;
            bead.position.set(edge.worldX, edge.yClamped, edge.worldZ + 0.025);
            (bead.material as THREE.MeshBasicMaterial).color.setHex(0xffe08a);
            markerSlot++;
          }

          badge =
            pullDir > 0
              ? '🤏 贴壁吸附拉坯中 · 向外缓慢拉宽'
              : pullDir < 0
                ? '🤏 贴壁吸附拉坯中 · 向内缓慢收窄'
                : '🤏 贴壁吸附拉坯中 · 沿陶壁缓慢修型';
        }
      } else if (wantsGlaze) {
        this.tmpNdc.set(rawPt.x * 2 - 1, 1 - rawPt.y * 2);
        this.raycaster.setFromCamera(this.tmpNdc, this.camera);
        this.wheelGroup.updateMatrixWorld(true);
        const hits = this.raycaster.intersectObject(this.vesselMesh, false);

        if (hits.length > 0) {
          const hitPt = hits[0].point;
          const yLocal = hitPt.y - VESSEL_BASE_Y;
          this.applyGlazeAtWorldY(yLocal, safeDt);

          const side: -1 | 1 = hitPt.x < 0 ? -1 : 1;
          this.tmpWorld.copy(hitPt).project(this.camera);
          const surfacePos: Vec2 = {
            x: (this.tmpWorld.x + 1) * 0.5,
            y: (1 - this.tmpWorld.y) * 0.5,
          };

          this.handSnaps.set(handKey, {
            handKey,
            snapped: true,
            magneticPreview: false,
            edgePos: surfacePos,
            rawPos: rawPt,
            side,
            mode: 'glaze',
            pullDir: 0,
          });

          if (markerSlot < this.contactBeadMeshes.length) {
            const bead = this.contactBeadMeshes[markerSlot];
            bead.visible = true;
            bead.position.set(hitPt.x, yLocal, hitPt.z + 0.025);
            (bead.material as THREE.MeshBasicMaterial).color.setHex(this.activeGlaze.hex);
            markerSlot++;
          }

          badge = `☝️ 指尖接触陶身 · 正在晕染「${this.activeGlaze.name}」`;
        } else {
          badge = `☝️ 已蘸「${this.activeGlaze.name}」· 指尖碰触陶器即可上色`;
        }
      } else if (inVerticalBand && inHorizBand && !(hand.isVirtual && this.activeTool === 'glaze')) {
        const side: -1 | 1 =
          !hand.isVirtual && Math.abs(worldHit.wx) < 0.16
            ? hand.handedness === 'Left'
              ? -1
              : 1
            : worldHit.wx < 0
              ? -1
              : 1;
        const edge = this.computeClayEdgePoint(worldHit.yLocal, side);
        const screenDist = Math.hypot(rawPt.x - edge.edgePos.x, rawPt.y - edge.edgePos.y);
        if (screenDist < 0.16) {
          this.handSnaps.set(handKey, {
            handKey,
            snapped: false,
            magneticPreview: true,
            edgePos: edge.edgePos,
            rawPos: rawPt,
            side,
            mode: this.activeTool,
            pullDir: 0,
          });
        }
      }
    }

    for (const k of Array.from(this.handGrabs.keys())) {
      if (!seenKeys.has(k)) this.handGrabs.delete(k);
    }

    this.currentGestureBadge =
      badge || '🤏 捏合吸附瓶壁拉坯 · ☝️ 伸食指碰触陶身上釉';
  }

  private updateArrangeMode(safeDt: number, frame: HandFrame): void {
    // Keep vase grounded cleanly at front angle
    this.wheelGroup.position.lerp(new THREE.Vector3(0, VESSEL_CENTER_Y, 0), Math.min(1, safeDt * 8));
    this.wheelGroup.rotation.x *= Math.exp(-safeDt * 8);
    this.wheelGroup.rotation.y *= Math.exp(-safeDt * 8);
    this.wheelGroup.scale.setScalar(1);

    if (this.heldArmTimer > 0) this.heldArmTimer -= safeDt;

    // Tracking lost > 250ms in camera mode cancels unstable pick cleanly
    if (!frame.isVirtualMode && frame.trackingLostMs > 250) {
      if (this.heldSpeciesId) {
        this.cancelHeldFlower();
      }
      this.draggingStemUid = null;
      this.arrangeCursorVisual = null;
      return;
    }

    const hand = frame.hands[0] ?? null;
    const mouthPos = this.getMouthScreenPos();

    if (!hand) {
      this.arrangeCursorVisual = this.heldSpeciesId
        ? {
            snappedToMouth: false,
            mouthPos,
            holdingFlowerName: getFlowerSpecies(this.heldSpeciesId).name,
            hoveredStemName: null,
            draggingStemName: null,
            pullingOut: false,
          }
        : null;
      return;
    }

    const pt = hand.pinchPoint;
    const worldHit = this.screenToVesselPlane(pt.x, pt.y);

    // 1. Holding a newly selected flower preview: 1:1 silky hand-following with ZERO mid-drag snapping!
    // Snaps smoothly into the nearest mouth slot ONLY upon release!
    if (this.heldSpeciesId) {
      const sp = getFlowerSpecies(this.heldSpeciesId);
      const distToMouth = Math.hypot(pt.x - mouthPos.x, pt.y - mouthPos.y);
      const nearMouth =
        distToMouth < 0.25 ||
        (worldHit !== null && Math.abs(worldHit.wx) < 1.38 && worldHit.yLocal > VESSEL_HEIGHT * 0.42);

      // Keep the translucent 3D flower glued directly 1:1 to the user's hand while moving!
      if (this.previewStemMesh && worldHit) {
        const stemMidY = VESSEL_HEIGHT + sp.outHeightRatio * VESSEL_HEIGHT * 0.42;
        const targetPos = new THREE.Vector3(
          worldHit.wx,
          worldHit.yLocal - stemMidY,
          0.26,
        );
        if (this.previewNeedsInitialPos) {
          this.previewStemMesh.position.copy(targetPos);
          this.previewNeedsInitialPos = false;
        } else {
          // Ultra-responsive direct follow (no sluggish drag or jarring snap mid-flight!)
          this.previewStemMesh.position.lerp(targetPos, Math.min(1, safeDt * 38));
        }
      }

      // Quietly compute best open slot for release (do NOT snap or rebuild preview while dragging!)
      const dropSlot = nearMouth ? this.pickNearestOpenSlot(worldHit?.wx ?? 0) : null;
      this.previewSnappedSlot = dropSlot ? dropSlot.slotIndex : null;
      if (dropSlot) {
        this.previewSnappedAzimuth = dropSlot.azimuth;
      }

      this.arrangeCursorVisual = {
        snappedToMouth: nearMouth && dropSlot !== null,
        mouthPos,
        holdingFlowerName: sp.name,
        hoveredStemName: null,
        draggingStemName: null,
        pullingOut: false,
      };

      // Confirm insertion:
      // 1) Continuous pinch/mouse drag from flower palette -> drag to vase mouth -> release to drop in!
      // 2) Quick tap/click on flower card (released while still over right palette) -> stays in carry mode -> click/pinch at mouth to drop in!
      if (this.heldArmTimer <= 0) {
        if (this.heldInteractionMode === 'drag') {
          if (!hand.isPinching) {
            if (nearMouth && this.previewSnappedSlot !== null) {
              this.commitHeldFlower(this.previewSnappedSlot, this.previewSnappedAzimuth);
              return;
            }
            // If user did a quick tap on the right palette without dragging out, smoothly switch to carry mode!
            if (pt.x >= 0.72) {
              this.heldInteractionMode = 'carry';
              this.heldPinchWasReleased = true;
            } else {
              this.cancelHeldFlower();
              this.flash('靠近瓶口再松手放入花枝');
              return;
            }
          }
        } else {
          // Carry mode: wait for next pinch/click at the vase mouth
          if (!hand.isPinching) {
            this.heldPinchWasReleased = true;
          } else if (this.heldPinchWasReleased && hand.isPinching) {
            if (nearMouth && this.previewSnappedSlot !== null) {
              this.commitHeldFlower(this.previewSnappedSlot, this.previewSnappedAzimuth);
            } else if (pt.x < 0.74) {
              this.cancelHeldFlower();
              this.flash('靠近瓶口放入花枝');
            }
            return;
          }
        }
      }

      this.currentGestureBadge = nearMouth
        ? this.heldInteractionMode === 'drag'
          ? `🌿 已吸附瓶口 · 松手放入「${sp.name}」`
          : `🌿 已吸附瓶口 · 点击/捏合放入「${sp.name}」`
        : `🤏 拖动「${sp.name}」移向瓶口放入`;
      return;
    }

    // 2. Adjusting or pulling out an already inserted stem!
    if (this.draggingStemUid !== null) {
      const stem = this.placedStems.find((s) => s.uid === this.draggingStemUid);
      if (!stem || !this.dragStartPos || !this.dragInitialStem) {
        this.draggingStemUid = null;
        return;
      }
      const sp = getFlowerSpecies(stem.speciesId);

      if (hand.isPinching) {
        const dx = pt.x - this.dragStartPos.x;
        const dy = pt.y - this.dragStartPos.y;
        const pullDownWorld = dy * 4.2;

        if (pullDownWorld > 0.18 * VESSEL_HEIGHT) {
          this.dragPullingOut = true;
        } else {
          this.dragPullingOut = false;
          // Horizontal drag -> azimuth rotation; vertical drag -> heightOffset (±0.12H) + slight tilt
          stem.azimuth = this.dragInitialStem.azimuth + dx * 3.8;
          const hLimit = 0.12 * VESSEL_HEIGHT;
          stem.heightOffset = Math.max(-hLimit, Math.min(hLimit, this.dragInitialStem.heightOffset - dy * 1.4));
          stem.tiltOffset = Math.max(-0.22, Math.min(0.26, this.dragInitialStem.tiltOffset + Math.abs(dx) * 0.45));
          stem.twistAngle = this.dragInitialStem.twistAngle + hand.tiltAngle * 0.45;
          this.rebuildSingleFlowerMesh(stem);
        }

        this.arrangeCursorVisual = {
          snappedToMouth: false,
          mouthPos,
          holdingFlowerName: null,
          hoveredStemName: null,
          draggingStemName: sp.name,
          pullingOut: this.dragPullingOut,
        };
        this.currentGestureBadge = this.dragPullingOut
          ? `⬇️ 松手即可拔出「${sp.name}」`
          : `🤏 正在调整「${sp.name}」方向与高低`;
      } else {
        // Released pinch -> commit pull-out or adjustment
        if (this.dragPullingOut) {
          this.placedStems = this.placedStems.filter((s) => s.uid !== stem.uid);
          this.rebuildAllFlowerMeshes();
          soundEngine.playDrip();
          this.flash(`已拔出「${sp.name}」，点「↶ 撤回」可恢复`);
        } else {
          stem.settleTime = 0.25;
        }
        this.draggingStemUid = null;
        this.dragStartPos = null;
        this.dragInitialStem = null;
        this.dragPullingOut = false;
      }
      return;
    }

    // 3. Hover raycast over existing inserted stems
    this.tmpNdc.set(pt.x * 2 - 1, 1 - pt.y * 2);
    this.raycaster.setFromCamera(this.tmpNdc, this.camera);
    this.arrangementGroup.updateMatrixWorld(true);
    const stemHits = this.raycaster.intersectObjects(this.arrangementGroup.children, true);
    const hitUid = stemHits.length > 0 ? (stemHits[0].object.userData.stemUid as number | undefined) ?? null : null;
    this.hoveredStemUid = hitUid;

    if (hitUid !== null) {
      const stem = this.placedStems.find((s) => s.uid === hitUid);
      const sp = stem ? getFlowerSpecies(stem.speciesId) : null;
      if (hand.isPinching && stem) {
        this.pushUndoSnapshot();
        this.draggingStemUid = hitUid;
        this.dragStartPos = { ...pt };
        this.dragInitialStem = { ...stem };
        this.dragPullingOut = false;
        return;
      }
      this.arrangeCursorVisual = {
        snappedToMouth: false,
        mouthPos,
        holdingFlowerName: null,
        hoveredStemName: sp?.name ?? null,
        draggingStemName: null,
        pullingOut: false,
      };
      this.currentGestureBadge = sp ? `✋ 捏住可调整「${sp.name}」，向下拉可拔出` : this.currentGestureBadge;
    } else {
      this.arrangeCursorVisual = {
        snappedToMouth: false,
        mouthPos,
        holdingFlowerName: null,
        hoveredStemName: null,
        draggingStemName: null,
        pullingOut: false,
      };
      this.currentGestureBadge =
        this.placedStems.length === 0
          ? '🌿 从右侧花材板选 1 枝主花或姿态枝放入瓶口'
          : `🌿 已插 ${this.placedStems.length}/${MAX_TOTAL_STEMS} 枝 · 可继续添枝或捏住花枝微调`;
    }
  }

  private updateInspectMode(dt: number, frame: HandFrame): void {
    const k = Math.min(1, dt * 8);
    // Keep vase+flower pivot cleanly centered around VESSEL_CENTER_Y; camera auto-frames full composite!
    this.wheelGroup.position.x += (0 - this.wheelGroup.position.x) * k;
    this.wheelGroup.position.y += (VESSEL_CENTER_Y - this.wheelGroup.position.y) * k;
    this.wheelGroup.position.z += (0 - this.wheelGroup.position.z) * k;
    const nextScale = this.wheelGroup.scale.x + (1.0 - this.wheelGroup.scale.x) * k;
    this.wheelGroup.scale.setScalar(nextScale);

    const pinchingHand =
      frame.hands.find((h) => `${h.handedness}-${h.id}` === this.inspectDragHandKey && h.isPinching) ??
      frame.hands.find((h) => h.isPinching);

    if (pinchingHand) {
      const hKey = `${pinchingHand.handedness}-${pinchingHand.id}`;
      const pt = pinchingHand.pinchPoint;
      if (this.inspectDragPos && this.inspectDragHandKey === hKey) {
        const dx = pt.x - this.inspectDragPos.x;
        const dy = pt.y - this.inspectDragPos.y;
        const yawStep = dx * 5.6;
        const pitchStep = dy * 4.0;
        this.inspectYaw += yawStep;
        this.inspectPitch = Math.max(-1.05, Math.min(1.05, this.inspectPitch + pitchStep));
        this.inspectVelYaw = yawStep / Math.max(0.008, dt);
        this.inspectVelPitch = pitchStep / Math.max(0.008, dt);
      }
      this.inspectDragPos = { ...pt };
      this.inspectDragHandKey = hKey;
    } else {
      this.inspectDragPos = null;
      this.inspectDragHandKey = null;
      const damp = Math.exp(-dt * 4.2);
      this.inspectVelYaw *= damp;
      this.inspectVelPitch *= damp;
      this.inspectYaw += this.inspectVelYaw * dt;
      this.inspectPitch = Math.max(-1.05, Math.min(1.05, this.inspectPitch + this.inspectVelPitch * dt));
    }

    this.wheelGroup.rotation.y = this.inspectYaw;
    this.wheelGroup.rotation.x = this.inspectPitch;

    // Smoothly soften floor contact shadow if user tilts vase steeply to inspect the bottom foot
    const uprightFactor = Math.max(0, 1 - Math.abs(this.inspectPitch) * 1.6);
    (this.vesselContactShadow.material as THREE.MeshBasicMaterial).opacity = uprightFactor;
    (this.floorShadowMesh.material as THREE.ShadowMaterial).opacity = 0.24 * (0.35 + 0.65 * uprightFactor);
  }

  /** Maps MediaPipe normalized video coords into viewport coords matching object-fit: cover on #ar-video */
  private mapVideoCoverToScreen(pt: Vec2): Vec2 {
    if (!this.videoAspectRatio) return pt;
    const va = this.videoAspectRatio;
    const sa = Math.max(0.2, this.viewportAspect);
    if (va > sa) {
      const scale = sa / va;
      return { x: (pt.x - 0.5) / scale + 0.5, y: pt.y };
    }
    const scale = va / sa;
    return { x: pt.x, y: (pt.y - 0.5) / scale + 0.5 };
  }

  /**
   * AR Photo Mode with Palm Snapping + Single-Hand Pinch Rotate + Two-Hand Pinch Zoom:
   * - Two hands pinching: smoothly scales ceramic up/down (0.38x..1.85x) by spreading/bringing hands together
   * - One hand pinching (or mouse drag): rotates yaw & pitch in 360° and holds the chosen orientation steady
   * - Open/cradling palm: seats ceramic bottom foot directly ON TOP of palm with soft contact shadow
   *   (can even cradle on left palm while right hand pinches to rotate!)
   */
  private updatePhotoMode(dt: number, frame: HandFrame, elapsed: number): void {
    const k = Math.min(1, dt * 11);
    const pinchingHands = frame.hands.filter((h) => h.isPinching);

    // 1. Two-Hand Pinch-to-Zoom (双手捏住放大/缩小)
    if (pinchingHands.length >= 2) {
      const p0 = pinchingHands[0].pinchPoint;
      const p1 = pinchingHands[1].pinchPoint;
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);

      if (this.photoZoomStartDist === null) {
        this.photoZoomStartDist = Math.max(0.05, dist);
        this.photoZoomStartScale = this.photoTargetScale;
      } else {
        const ratio = dist / this.photoZoomStartDist;
        this.photoTargetScale = Math.max(0.38, Math.min(1.85, this.photoZoomStartScale * ratio));
        this.photoScaleManual = true;
      }

      this.photoRotDragPos = null;
      this.photoRotHandKey = null;
      this.photoInteractionState = 'zoom';
    } else {
      this.photoZoomStartDist = null;

      // 2. Single-Hand Pinch-to-Rotate Direction (单手捏住 / 鼠标拖动调整朝向)
      if (pinchingHands.length === 1) {
        const h = pinchingHands[0];
        const hKey = `${h.handedness}-${h.id}`;
        const pt = h.pinchPoint;
        if (this.photoRotDragPos && this.photoRotHandKey === hKey) {
          const dx = pt.x - this.photoRotDragPos.x;
          const dy = pt.y - this.photoRotDragPos.y;
          this.inspectYaw += dx * 5.2;
          this.inspectPitch = Math.max(-1.05, Math.min(1.05, this.inspectPitch + dy * 3.8));
          if (Math.hypot(dx, dy) > 0.002) {
            this.photoManualRotated = true;
          }
        }
        this.photoRotDragPos = { ...pt };
        this.photoRotHandKey = hKey;
        this.photoInteractionState = 'rotate';
      } else {
        this.photoRotDragPos = null;
        this.photoRotHandKey = null;
        this.photoInteractionState = 'idle';
      }
    }

    // 3. Open-Palm Cradling Anchor (supports cradling on one palm even while the other hand rotates!)
    const realHands = !frame.isVirtualMode ? frame.hands : [];
    const palmHand =
      pinchingHands.length < 2
        ? realHands.find((h) => h.isOpenPalm) ??
          realHands.find((h) => !h.isPinching && h.landmarks.length >= 21) ??
          null
        : null;

    if (palmHand && palmHand.landmarks.length >= 21) {
      const lms = palmHand.landmarks;
      const rawCup: Vec2 = {
        x: lms[0].x * 0.22 + lms[5].x * 0.25 + lms[9].x * 0.30 + lms[17].x * 0.23,
        y: lms[0].y * 0.20 + lms[5].y * 0.26 + lms[9].y * 0.32 + lms[17].y * 0.22 - 0.018,
      };
      const screenCup = this.mapVideoCoverToScreen(rawCup);
      const hit = this.screenToVesselPlane(screenCup.x, screenCup.y);

      if (hit) {
        // Respect user's two-hand manual zoom if set; otherwise adapt subtly to palm distance
        if (!this.photoScaleManual) {
          const palmSpan = Math.hypot(lms[9].x - lms[0].x, lms[9].y - lms[0].y);
          const desiredScale = Math.max(0.50, Math.min(0.95, palmSpan * 3.85));
          this.photoTargetScale += (desiredScale - this.photoTargetScale) * Math.min(1, dt * 7);
        }

        const footLift = VESSEL_HEIGHT * 0.5 * this.photoTargetScale;
        const targetX = hit.wx;
        const targetY = hit.wy + footLift;

        if (!this.photoLastPalmWorld) {
          this.photoLastPalmWorld = new THREE.Vector3(targetX, targetY, 0);
        } else {
          this.photoLastPalmWorld.set(targetX, targetY, 0);
        }

        this.wheelGroup.position.x += (targetX - this.wheelGroup.position.x) * k;
        this.wheelGroup.position.y += (targetY - this.wheelGroup.position.y) * k;
        this.wheelGroup.position.z += (0 - this.wheelGroup.position.z) * k;
        this.wheelGroup.scale.setScalar(
          this.wheelGroup.scale.x + (this.photoTargetScale - this.wheelGroup.scale.x) * k,
        );

        const wristRoll = Math.max(-0.22, Math.min(0.22, -palmHand.tiltAngle * 0.22));
        this.wheelGroup.rotation.z += (wristRoll - this.wheelGroup.rotation.z) * Math.min(1, dt * 7);
        this.wheelGroup.rotation.x += (this.inspectPitch - this.wheelGroup.rotation.x) * Math.min(1, dt * 10);
        this.wheelGroup.rotation.y = this.photoManualRotated
          ? this.inspectYaw
          : this.inspectYaw + elapsed * 0.18;

        const baseR = Math.max(0.45, this.radii[0]);
        this.palmShadowMesh.visible = true;
        this.palmShadowMesh.scale.setScalar(baseR * 1.45);
        this.photoPalmLocked = true;
        if (this.photoInteractionState === 'idle') {
          this.photoInteractionState = 'palm';
        }
        return;
      }
    }

    // No open palm currently cradling -> hold last position calmly & apply current scale + chosen direction!
    this.photoPalmLocked = false;
    this.palmShadowMesh.visible = false;

    const fallbackX = this.photoLastPalmWorld?.x ?? 0;
    // Keep foot anchored cleanly when scaling after cradling on palm, else center-stage
    const fallbackY = this.photoLastPalmWorld
      ? this.photoLastPalmWorld.y
      : VESSEL_CENTER_Y;
    const targetScale = this.photoScaleManual || this.photoLastPalmWorld ? this.photoTargetScale : 0.88;

    this.wheelGroup.scale.setScalar(
      this.wheelGroup.scale.x + (targetScale - this.wheelGroup.scale.x) * k,
    );
    this.wheelGroup.position.x += (fallbackX - this.wheelGroup.position.x) * Math.min(1, dt * 7);
    this.wheelGroup.position.y += (fallbackY - this.wheelGroup.position.y) * Math.min(1, dt * 7);
    this.wheelGroup.position.z += (0 - this.wheelGroup.position.z) * Math.min(1, dt * 7);
    this.wheelGroup.rotation.z += (0 - this.wheelGroup.rotation.z) * Math.min(1, dt * 7);
    this.wheelGroup.rotation.x += (this.inspectPitch - this.wheelGroup.rotation.x) * Math.min(1, dt * 10);
    this.wheelGroup.rotation.y = this.photoManualRotated
      ? this.inspectYaw
      : this.inspectYaw + elapsed * 0.22;
  }

  public getHudState(): SceneHudState {
    if (this.stageMode === 'arrange') {
      const catSpecies = FLOWER_SPECIES.filter((f) => f.category === this.activeFlowerCat);
      const count = this.placedStems.length;
      const defaultHint = this.heldSpeciesId
        ? `🌿 将「${getFlowerSpecies(this.heldSpeciesId).name}」移到瓶口吸附处放入`
        : '🌿 选右侧花材移至瓶口放入 · 捏住已插花枝调高低或向下拔出';

      return {
        title: '器叙',
        subtitle: '器花雅集',
        hint: this.flashTimer > 0 ? this.flashText : defaultHint,
        gestureBadge: this.currentGestureBadge,
        metrics: [
          { label: '已插花枝', value: `${count}/${MAX_TOTAL_STEMS}` },
          { label: '雅致配比', value: '1主+1枝+3叶' },
        ],
        subModes: [
          { id: 'main', label: `主花 ${this.getCategoryCount('main')}/${CATEGORY_LIMITS.main}`, active: this.activeFlowerCat === 'main' },
          { id: 'branch', label: `姿态枝 ${this.getCategoryCount('branch')}/${CATEGORY_LIMITS.branch}`, active: this.activeFlowerCat === 'branch' },
          { id: 'leaf', label: `衬叶 ${this.getCategoryCount('leaf')}/${CATEGORY_LIMITS.leaf}`, active: this.activeFlowerCat === 'leaf' },
        ],
        dockTitle: `花材 · ${count}/${MAX_TOTAL_STEMS}`,
        dockItems: catSpecies.map((sp) => {
          const placed = this.hasSpeciesPlaced(sp.id);
          const check = this.canAddSpecies(sp.id);
          return {
            id: sp.id,
            label: sp.name,
            icon: '🌿',
            svg: sp.silhouetteSvg,
            colors: sp.colors,
            active: this.heldSpeciesId === sp.id,
            disabled: !check.ok && this.heldSpeciesId !== sp.id,
            badge: placed ? '已满' : !check.ok ? '已满' : '0/1',
          };
        }),
        canPhoto: true,
        photoLabel: '完成瓶花 · 去赏器 →',
      };
    }

    const glazedPct = Math.round((this.glazedRings.reduce((a, b) => a + b, 0) / RING_COUNT) * 100);
    const defaultHint = '🤏 捏住吸附陶壁拉坯 ｜ ☝️ 伸食指碰触陶身上釉';

    return {
      title: '器叙',
      subtitle: '器花雅集',
      hint: this.flashTimer > 0 ? this.flashText : defaultHint,
      gestureBadge: this.currentGestureBadge,
      metrics: [
        { label: '当前釉色', value: this.activeGlaze.name },
        { label: '施釉覆盖', value: `${glazedPct}%` },
      ],
      subModes: [
        { id: 'sculpt', label: '🤏 捏合拉坯', active: this.activeTool === 'sculpt' },
        { id: 'glaze', label: '☝️ 食指施釉', active: this.activeTool === 'glaze' },
      ],
      dockTitle: '釉色',
      dockItems: GLAZES.map((g) => ({
        id: g.id,
        label: g.name,
        icon: '●',
        color: g.css,
        active: this.activeGlaze.id === g.id && this.activeTool === 'glaze',
      })),
      canPhoto: true,
      photoLabel: '继续瓶花 →',
    };
  }

  public getVerdict(): DishVerdict {
    const glazes = Array.from(this.usedGlazes);
    const glazeDesc = glazes.length > 0 ? glazes.slice(0, 2).join('·') : '素胎原泥';
    const flowers = this.placedStems.map((s) => getFlowerSpecies(s.speciesId).name);

    if (flowers.length > 0) {
      const flowerSummary = flowers.slice(0, 2).join('、');
      return {
        stars: '器花雅集',
        title: `${glazeDesc} · 瓶花雅作`,
        subtitle: `制器留形，折枝成景 · 配${flowerSummary}`,
        stats: `器釉 ${glazeDesc}  ·  折枝 ${flowers.length} 枝`,
        accentColor: '#C64A32',
        sceneLabel: '器叙 · 器花雅集',
        sceneEn: '',
        theme: 'pottery',
      };
    }

    return {
      stars: '器花雅集',
      title: glazes.length > 0 ? `${glazes[0]}釉 · 手作雅器` : '素心原泥 · 手作陶坯',
      subtitle: '制器留形，素手成景',
      stats: `器釉 ${glazeDesc}  ·  手作拉坯`,
      accentColor: '#C64A32',
      sceneLabel: '器叙 · 器花雅集',
      sceneEn: '',
      theme: 'pottery',
    };
  }
}
