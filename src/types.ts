export type SceneId = 'pottery';

export type BeautyPreset = 'natural' | 'soft' | 'off';

export type GestureKind =
  | 'idle'
  | 'pinch'
  | 'fist'
  | 'open'
  | 'point';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Landmark3D {
  x: number;
  y: number;
  z: number;
}

export interface TrackedHand {
  id: number;
  handedness: 'Left' | 'Right';
  /** Mirrored normalized screen coords [0..1], where 0 is left/top */
  palm: Vec2;
  indexTip: Vec2;
  thumbTip: Vec2;
  pinchPoint: Vec2;
  /** Raw 21 landmarks in mirrored normalized screen coords */
  landmarks: Landmark3D[];
  /** Velocity of palm in normalized screen units / second */
  vx: number;
  vy: number;
  speed: number;
  /** Pinch strength 0..1 */
  pinchStrength: number;
  isPinching: boolean;
  isFist: boolean;
  isOpenPalm: boolean;
  /** True when palm is relatively flat/open and steady (for holding dish/cup) */
  isPalmSteady: boolean;
  gesture: GestureKind;
  /** Wrist roll angle in radians (-PI..PI), 0 = upright */
  tiltAngle: number;
  /** Upward flick impulse (> 0 when flicking upward rapidly) */
  tossImpulse: number;
  /** Downward chop impulse (> 0 when chopping downward rapidly) */
  chopImpulse: number;
  /** High-frequency finger rub / sprinkle intensity 0..1 */
  sprinkleIntensity: number;
  /** Lateral wave speed for fanning flame/smoke */
  waveIntensity: number;
  /** Virtual hand indicator (from mouse/touch fallback) */
  isVirtual?: boolean;
}

export interface HandFrame {
  hands: TrackedHand[];
  timestamp: number;
  /** Milliseconds since last real hand detection (used for 120ms/250ms debounce & fade) */
  trackingLostMs: number;
  /** True when operating in virtual mouse/touch fallback mode */
  isVirtualMode: boolean;
  /** Active palm anchor for AR holding (screen normalized 0..1) */
  palmAnchor: Vec2 | null;
}

export interface DishVerdict {
  stars: string;
  title: string;
  subtitle: string;
  stats: string;
  accentColor: string;
  sceneLabel: string;
  sceneEn: string;
  theme: SceneId;
}

export interface SceneActionButton {
  id: string;
  label: string;
  sublabel?: string;
  icon: string;
  svg?: string;
  colors?: [string, string];
  color?: string;
  active?: boolean;
  recommended?: boolean;
  urgent?: boolean;
  disabled?: boolean;
  badge?: string;
}

export interface IngredientDonenessRow {
  name: string;
  icon: string;
  added: boolean;
  /** 0..1.25 where 0.72..0.92 is ideal golden window, >0.96 is burnt */
  doneness: number;
  statusText: string;
  state: 'waiting' | 'raw' | 'ideal' | 'burnt';
}

export interface LiveCookingHud {
  /** Active timing cue instructing the player what to do right now */
  cueTitle: string;
  cueDetail: string;
  cueUrgency: 'normal' | 'action' | 'urgent' | 'done';
  /** Overall dish doneness 0..1.2 */
  overallDoneness: number;
  overallStateLabel: string;
  /** Pan scorch/stick warning 0..1 (resets on toss!) */
  stickRisk: number;
  /** Salt status summary */
  saltStatus: string;
  /** Elapsed cooking time in seconds */
  cookSeconds: number;
  /** Whether burner fire is still ON */
  fireOn: boolean;
  /** Per-ingredient real-time doneness rows */
  ingredients: IngredientDonenessRow[];
  /** Live score preview or final score (0..100) */
  score: number;
  grade: string;
}

export interface SceneHudState {
  title: string;
  subtitle: string;
  hint: string;
  gestureBadge: string;
  metrics: { label: string; value: string; progress?: number; danger?: boolean }[];
  dockTitle: string;
  dockItems: SceneActionButton[];
  subModes?: { id: string; label: string; active: boolean }[];
  /** Optional live cooking timing & doneness HUD panel (used by Chinese Restaurant) */
  cookingHud?: LiveCookingHud;
  canPhoto: boolean;
  photoLabel: string;
}

export interface InteractiveScene {
  readonly id: SceneId;
  mount(container: HTMLElement): void;
  unmount(): void;
  resize(width: number, height: number): void;
  update(dt: number, frame: HandFrame, elapsed: number): void;
  getHudState(): SceneHudState;
  handleDockAction(id: string): void;
  handleSubMode(id: string): void;
  reset(): void;
  /** Enter/exit AR photo mode (hides background, floats finished dish/cup cleanly) */
  setPhotoMode(active: boolean, palmAnchor?: Vec2 | null): void;
  /** Get the Three.js WebGL canvas for Polaroid compositing */
  getRenderCanvas(): HTMLCanvasElement;
  /** Force a synchronous render right before Polaroid drawImage capture */
  renderNow(): void;
  /** Generate witty verdict for the Polaroid card */
  getVerdict(): DishVerdict;
  /** Trigger an interactive demo burst from UI button if user wants */
  triggerQuickAction?(action: string): void;
}
