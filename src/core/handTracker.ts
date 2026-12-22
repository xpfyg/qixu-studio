import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { GestureKind, HandFrame, Landmark3D, TrackedHand, Vec2 } from '../types';

interface PrevHandState {
  palm: Vec2;
  pinchPoint: Vec2;
  vx: number;
  vy: number;
  lastTime: number;
  wasPinching: boolean;
  wasPointing: boolean;
  pinchStrengthSmooth: number;
}

export type CameraStatus = 'idle' | 'loading' | 'active' | 'denied' | 'error';

/**
 * High-precision local-offline MediaPipe HandLandmarker wrapper:
 * - Adaptive velocity smoothing (steady when aiming/drawing slowly, snappy on fast strokes)
 * - Hysteresis pinch detection (enter < 0.56, exit > 0.68) so held strokes NEVER drop mid-line
 * - Zero auto-termination hold timers (all confirmations are explicit manual clicks/pinches)
 */
export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private video: HTMLVideoElement | null = null;
  private stream: MediaStream | null = null;
  private status: CameraStatus = 'idle';
  private statusMessage = '鼠标体验模式 · 可点击开启摄像头';
  private lastVideoTime = -1;
  private lastRealHandTime = 0;
  private lastRealHands: TrackedHand[] = [];

  private prevStates = new Map<string, PrevHandState>();

  // Virtual pointer fallback state
  private virtualActive = false;
  private virtualPos: Vec2 = { x: 0.5, y: 0.5 };
  private virtualPrevPos: Vec2 = { x: 0.5, y: 0.5 };
  private virtualDown = false;

  public getStatus(): { status: CameraStatus; message: string } {
    return { status: this.status, message: this.statusMessage };
  }

  public getVideo(): HTMLVideoElement | null {
    return this.video;
  }

  public isCameraActive(): boolean {
    return this.status === 'active' && !!this.video && this.video.readyState >= 2;
  }

  /** Allows UI palette drag-start (e.g. pressing down on a flower card) to seamlessly continue as a stage drag */
  public setVirtualDragActive(active: boolean, clientX?: number, clientY?: number): void {
    this.virtualDown = active;
    if (active && clientX !== undefined && clientY !== undefined) {
      this.virtualActive = true;
      this.virtualPos = {
        x: Math.min(1, Math.max(0, clientX / Math.max(1, window.innerWidth))),
        y: Math.min(1, Math.max(0, clientY / Math.max(1, window.innerHeight))),
      };
    }
  }

  public attachPointerFallback(target: HTMLElement): () => void {
    const onMove = (e: PointerEvent) => {
      const rect = target.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.virtualActive = true;
      this.virtualPos = {
        x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
      };
    };
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) {
        this.virtualDown = true;
        onMove(e);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.button === 0) {
        this.virtualDown = false;
      }
    };
    const onLeave = () => {
      this.virtualDown = false;
      this.virtualActive = false;
    };

    window.addEventListener('pointermove', onMove);
    target.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    document.addEventListener('pointerleave', onLeave);

    return () => {
      window.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointerleave', onLeave);
    };
  }

  public async startCamera(videoEl: HTMLVideoElement): Promise<boolean> {
    this.video = videoEl;
    this.status = 'loading';
    this.statusMessage = '正在加载本地手部追踪模型…';

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      });
      this.stream = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      if (!this.landmarker) {
        const base = import.meta.env.BASE_URL || '/';
        const wasmPath = `${base}mediapipe/wasm`;
        const modelPath = `${base}mediapipe/hand_landmarker.task`;
        const vision = await FilesetResolver.forVisionTasks(wasmPath);
        try {
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.48,
            minHandPresenceConfidence: 0.48,
            minTrackingConfidence: 0.5,
          });
        } catch {
          this.landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.48,
            minHandPresenceConfidence: 0.48,
            minTrackingConfidence: 0.5,
          });
        }
      }

      this.status = 'active';
      this.statusMessage = '美颜手势追踪中';
      this.lastRealHandTime = performance.now();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('denied') || msg.toLowerCase().includes('permission')) {
        this.status = 'denied';
        this.statusMessage = '未授予摄像头权限 · 鼠标模式';
      } else {
        this.status = 'error';
        this.statusMessage = '未检测到摄像头 · 鼠标模式';
      }
      return false;
    }
  }

  public stopCamera(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    this.status = 'idle';
    this.statusMessage = '鼠标体验模式 · 可点击开启摄像头';
    this.lastRealHands = [];
    this.prevStates.clear();
  }

  public detect(nowMs: number, dt: number): HandFrame {
    let hands: TrackedHand[] = [];
    let isVirtualMode = true;
    let trackingLostMs = 0;

    if (this.status === 'active' && this.landmarker && this.video && this.video.readyState >= 2) {
      isVirtualMode = false;
      if (this.video.currentTime !== this.lastVideoTime) {
        this.lastVideoTime = this.video.currentTime;
        const result = this.landmarker.detectForVideo(this.video, nowMs);
        const lmList = result.landmarks || [];
        const handednessList = result.handednesses || [];

        const detected: TrackedHand[] = [];
        for (let i = 0; i < lmList.length; i++) {
          const rawLms = lmList[i];
          const category = handednessList[i]?.[0]?.categoryName;
          const handedness: 'Left' | 'Right' = category === 'Left' ? 'Right' : 'Left';
          detected.push(this.analyzeHand(rawLms, handedness, i, nowMs, dt));
        }

        if (detected.length > 0) {
          this.lastRealHandTime = nowMs;
          this.lastRealHands = detected;
          hands = detected;
        } else {
          trackingLostMs = nowMs - this.lastRealHandTime;
          hands = trackingLostMs < 350 ? this.lastRealHands : [];
        }
      } else {
        trackingLostMs = this.lastRealHands.length > 0 ? nowMs - this.lastRealHandTime : 1000;
        hands = trackingLostMs < 350 ? this.lastRealHands : [];
      }
    } else {
      isVirtualMode = true;
      const vh = this.buildVirtualHand(nowMs, dt);
      if (vh) hands = [vh];
    }

    const palmAnchor = hands[0]?.palm ?? null;

    return {
      hands,
      timestamp: nowMs,
      trackingLostMs,
      isVirtualMode,
      palmAnchor,
    };
  }

  private analyzeHand(
    rawLms: Landmark3D[],
    handedness: 'Left' | 'Right',
    id: number,
    nowMs: number,
    dt: number,
  ): TrackedHand {
    const landmarks: Landmark3D[] = rawLms.map((p) => ({
      x: 1 - p.x,
      y: p.y,
      z: p.z,
    }));

    const wrist = landmarks[0];
    const thumbTip = landmarks[4];
    const indexMcp = landmarks[5];
    const indexTip = landmarks[8];
    const middleMcp = landmarks[9];
    const middleTip = landmarks[12];
    const ringMcp = landmarks[13];
    const ringTip = landmarks[16];
    const pinkyMcp = landmarks[17];
    const pinkyTip = landmarks[20];

    const rawPalm: Vec2 = {
      x: (wrist.x + indexMcp.x + middleMcp.x + ringMcp.x + pinkyMcp.x) / 5,
      y: (wrist.y + indexMcp.y + middleMcp.y + ringMcp.y + pinkyMcp.y) / 5,
    };
    const rawPinchPoint: Vec2 = {
      x: thumbTip.x * 0.42 + indexTip.x * 0.58,
      y: thumbTip.y * 0.42 + indexTip.y * 0.58,
    };

    // Robust hand scale combining wrist-to-middle-MCP & palm width so tilted hands keep consistent pinch threshold!
    const palmLen = Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y);
    const palmWidth = Math.hypot(indexMcp.x - pinkyMcp.x, indexMcp.y - pinkyMcp.y);
    const handScale = Math.max(0.055, palmLen * 0.65 + palmWidth * 0.55);

    const key = `${handedness}-${id}`;
    const prev = this.prevStates.get(key);
    const frameDt = prev ? Math.min(0.12, Math.max(0.01, (nowMs - prev.lastTime) / 1000)) : Math.max(0.016, dt);

    // Adaptive One-Euro-style smoothing: rock-steady when moving slowly, snappy when moving fast!
    const rawDelta = prev ? Math.hypot(rawPinchPoint.x - prev.pinchPoint.x, rawPinchPoint.y - prev.pinchPoint.y) : 0;
    const rawSpeed = rawDelta / frameDt;
    const smoothRate = Math.min(28, 7.5 + rawSpeed * 22);
    const alpha = 1 - Math.exp(-frameDt * smoothRate);

    const palm: Vec2 = prev
      ? { x: prev.palm.x + (rawPalm.x - prev.palm.x) * alpha, y: prev.palm.y + (rawPalm.y - prev.palm.y) * alpha }
      : rawPalm;
    const pinchPoint: Vec2 = prev
      ? {
          x: prev.pinchPoint.x + (rawPinchPoint.x - prev.pinchPoint.x) * alpha,
          y: prev.pinchPoint.y + (rawPinchPoint.y - prev.pinchPoint.y) * alpha,
        }
      : rawPinchPoint;

    const instVx = prev ? (palm.x - prev.palm.x) / frameDt : 0;
    const instVy = prev ? (palm.y - prev.palm.y) / frameDt : 0;
    const vx = prev ? prev.vx * 0.45 + instVx * 0.55 : 0;
    const vy = prev ? prev.vy * 0.45 + instVy * 0.55 : 0;
    const speed = Math.hypot(vx, vy);

    // 3D-assisted pinch distance (2D + gentle z) normalized by robust handScale
    const dx = thumbTip.x - indexTip.x;
    const dy = thumbTip.y - indexTip.y;
    const dz = (thumbTip.z - indexTip.z) * 0.45;
    const pinchRatio = Math.hypot(dx, dy, dz) / handScale;

    // Hysteresis pinch state: snaps ON below 0.54, stays locked until opening past 0.68 -> zero broken lines!
    const wasPinching = prev?.wasPinching ?? false;
    const isPinching = wasPinching ? pinchRatio < 0.68 : pinchRatio < 0.54;
    const rawStrength = Math.max(0, Math.min(1, (0.88 - pinchRatio) / 0.52));
    const pinchStrength = prev ? prev.pinchStrengthSmooth * 0.35 + rawStrength * 0.65 : rawStrength;

    const ext = (tip: Landmark3D, mcp: Landmark3D) =>
      Math.hypot(tip.x - wrist.x, tip.y - wrist.y) /
      Math.max(0.03, Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y));

    const indexExt = ext(indexTip, indexMcp);
    const middleExt = ext(middleTip, middleMcp);
    const ringExt = ext(ringTip, ringMcp);
    const pinkyExt = ext(pinkyTip, pinkyMcp);

    // Hysteresis for single-index-finger Point gesture (☝️ = Glazing in Pottery Studio!)
    const wasPointing = prev?.wasPointing ?? false;
    const isPointing = !isPinching && (
      wasPointing
        ? indexExt > 1.24 && middleExt < 1.44 && ringExt < 1.42
        : indexExt > 1.38 && middleExt < 1.3 && ringExt < 1.28 && pinkyExt < 1.32
    );

    const curledCount =
      (indexExt < 1.28 ? 1 : 0) +
      (middleExt < 1.25 ? 1 : 0) +
      (ringExt < 1.25 ? 1 : 0) +
      (pinkyExt < 1.25 ? 1 : 0);
    const isFist = curledCount >= 3 && !isPinching && !isPointing;

    const extendedCount =
      (indexExt > 1.45 ? 1 : 0) +
      (middleExt > 1.48 ? 1 : 0) +
      (ringExt > 1.42 ? 1 : 0) +
      (pinkyExt > 1.38 ? 1 : 0);
    const isOpenPalm = extendedCount >= 4 && !isPinching && !isPointing;

    let gesture: GestureKind = 'idle';
    if (isPinching) gesture = 'pinch';
    else if (isPointing) gesture = 'point';
    else if (isFist) gesture = 'fist';
    else if (isOpenPalm) gesture = 'open';

    const tiltAngle = Math.atan2(middleMcp.x - wrist.x, -(middleMcp.y - wrist.y));

    this.prevStates.set(key, {
      palm,
      pinchPoint,
      vx,
      vy,
      lastTime: nowMs,
      wasPinching: isPinching,
      wasPointing: isPointing,
      pinchStrengthSmooth: pinchStrength,
    });

    return {
      id,
      handedness,
      palm,
      indexTip: { x: indexTip.x, y: indexTip.y },
      thumbTip: { x: thumbTip.x, y: thumbTip.y },
      pinchPoint,
      landmarks,
      vx,
      vy,
      speed,
      pinchStrength,
      isPinching,
      isFist,
      isOpenPalm,
      isPalmSteady: false,
      gesture,
      tiltAngle,
      tossImpulse: 0,
      chopImpulse: 0,
      sprinkleIntensity: isPinching ? 1 : 0,
      waveIntensity: 0,
    };
  }

  private buildVirtualHand(nowMs: number, dt: number): TrackedHand | null {
    if (!this.virtualActive) return null;
    const safeDt = Math.max(0.01, dt);
    const vx = (this.virtualPos.x - this.virtualPrevPos.x) / safeDt;
    const vy = (this.virtualPos.y - this.virtualPrevPos.y) / safeDt;
    this.virtualPrevPos = { ...this.virtualPos };
    const speed = Math.hypot(vx, vy);

    const isPinching = this.virtualDown;
    const isOpenPalm = !isPinching;

    return {
      id: 0,
      handedness: 'Right',
      palm: { ...this.virtualPos },
      indexTip: { ...this.virtualPos },
      thumbTip: { ...this.virtualPos },
      pinchPoint: { ...this.virtualPos },
      landmarks: [],
      vx,
      vy,
      speed,
      pinchStrength: isPinching ? 1 : 0,
      isPinching,
      isFist: false,
      isOpenPalm,
      isPalmSteady: false,
      gesture: isPinching ? 'pinch' : 'open',
      tiltAngle: 0,
      tossImpulse: 0,
      chopImpulse: 0,
      sprinkleIntensity: isPinching ? 1 : 0,
      waveIntensity: 0,
      isVirtual: true,
    };
  }
}
