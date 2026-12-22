import type { HandFrame, TrackedHand, Vec2 } from '../types';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export interface HandSnapVisual {
  handKey: string;
  snapped: boolean;
  magneticPreview: boolean;
  edgePos: Vec2;
  rawPos: Vec2;
  side: -1 | 1;
  mode: 'sculpt' | 'glaze';
  pullDir: -1 | 0 | 1;
}

export interface UiButtonSnap {
  label: string;
  centerPos: Vec2; // normalized screen coords (0..1) of button center
}

export interface ArrangeCursorVisual {
  /** True when holding a flower preview near vase mouth */
  snappedToMouth: boolean;
  mouthPos: Vec2;
  /** Non-null when holding a new flower species */
  holdingFlowerName: string | null;
  /** Non-null when hovering or dragging an inserted stem */
  hoveredStemName: string | null;
  draggingStemName: string | null;
  pullingOut: boolean;
}

export interface CursorGestureContext {
  sceneId: 'pottery';
  stageMode: 'create' | 'arrange' | 'inspect' | 'photo' | 'review';
  activeModeLabel: string; // '拉坯' / '上釉' / '插花'
  activeGlazeName?: string;
  activeGlazeColor?: string;
  uiButtonSnaps?: Map<string, UiButtonSnap>;
  handSnaps?: Map<string, HandSnapVisual>;
  arrangeVisual?: ArrangeCursorVisual | null;
}

/**
 * Draws hand skeleton strictly inside the PiP camera frame.
 */
export function drawPipSkeleton(
  canvas: HTMLCanvasElement,
  frame: HandFrame,
  accentColor: string,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (frame.isVirtualMode || frame.hands.length === 0) return;

  const opacity = frame.trackingLostMs > 250 ? 0.25 : 0.78;

  ctx.save();
  ctx.beginPath();
  ctx.rect(4, 4, w - 8, h - 26);
  ctx.clip();

  const activePinchCount = frame.hands.filter((h) => h.isPinching).length;

  for (const hand of frame.hands) {
    if (hand.landmarks.length < 21) continue;
    drawSkeletonLines(ctx, hand, w, h, accentColor, opacity);
  }
  ctx.restore();
}

/**
 * Draws the on-screen thumb+index pointer dot WITH a live floating gesture-state pill
 * right beside the dot so the user always feels & perceives their exact hand state!
 */
export function drawStageReticle(
  canvas: HTMLCanvasElement,
  frame: HandFrame,
  accentColor: string,
  gestureCtx: CursorGestureContext,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (!frame.isVirtualMode && frame.trackingLostMs > 250) return;

  const activePinchCount = frame.hands.filter((h) => h.isPinching).length;

  for (const hand of frame.hands) {
    const handKey = `${hand.handedness}-${hand.id}`;
    const uiSnap = gestureCtx.uiButtonSnaps?.get(handKey);
    // Keep the cradling open palm visually clean in AR photo mode so user sees the ceramic resting naturally on their skin!
    if (gestureCtx.stageMode === 'photo' && !uiSnap && !hand.isVirtual && hand.isOpenPalm) {
      continue;
    }
    const snap = uiSnap ? undefined : gestureCtx.handSnaps?.get(handKey);
    const isSnappedToClay = Boolean(snap?.snapped);

    // Priority of magnetic cursor anchor:
    // 1. UI button magnetic lock (rock-steady on button center so selection never jitters!)
    // 2. 3D clay edge / surface lock while sculpting or touching clay to glaze
    // 3. Natural 1:1 fingertip/pinch point (in 'arrange' mode, cursor NEVER snaps while dragging so flower stays 100% responsive!)
    const arrVis = !uiSnap && gestureCtx.stageMode === 'arrange' ? gestureCtx.arrangeVisual : null;
    const isNearMouthDrop = Boolean(arrVis?.snappedToMouth && arrVis.holdingFlowerName);
    const isPotteryGlazePoint =
      gestureCtx.stageMode === 'create' && !hand.isVirtual && hand.gesture === 'point';
    const rawPt = isPotteryGlazePoint ? hand.indexTip : hand.pinchPoint;
    const pt = uiSnap
      ? uiSnap.centerPos
      : isSnappedToClay && snap
        ? snap.edgePos
        : rawPt;
    const cx = pt.x * w;
    const cy = pt.y * h;
    const rawX = rawPt.x * w;
    const rawY = rawPt.y * h;

    const isGlazeActive =
      !uiSnap && ((isSnappedToClay && snap?.mode === 'glaze') || isPotteryGlazePoint);
    const activeDotColor = uiSnap
      ? '#FFE08A'
      : arrVis?.pullingOut
        ? '#E67A62'
        : isNearMouthDrop
          ? '#DEB98A'
          : isGlazeActive && gestureCtx.activeGlazeColor
            ? gestureCtx.activeGlazeColor
            : isSnappedToClay || hand.isPinching
              ? '#FFE08A'
              : accentColor;

    ctx.save();

    // 0a. When dragging a flower near the vase mouth, show a subtle 6px drop-target dot on the mouth ONLY
    // (leaving the user's hand cursor & flower 100% free and responsive until release!)
    if (isNearMouthDrop && arrVis) {
      const mx = arrVis.mouthPos.x * w;
      const my = arrVis.mouthPos.y * h;
      ctx.save();
      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(222, 185, 138, 0.85)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.85)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // 0b. Subtle elastic tether ONLY when actively pulling clay edge (never cluttered on UI!)
    if (isSnappedToClay && snap && snap.mode === 'sculpt') {
      const tetherDist = Math.hypot(rawX - cx, rawY - cy);
      if (tetherDist > 16) {
        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([4, 4]);
        ctx.moveTo(cx, cy);
        ctx.lineTo(rawX, rawY);
        ctx.strokeStyle = 'rgba(255, 224, 138, 0.34)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(rawX, rawY, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 240, 210, 0.42)';
        ctx.fill();
        ctx.restore();
      }
    } else if (snap?.magneticPreview) {
      // 0c. Hovering near clay rim -> show magnetic snap target dot on the exact 3D clay edge
      const ex = snap.edgePos.x * w;
      const ey = snap.edgePos.y * h;
      ctx.save();
      ctx.beginPath();
      ctx.setLineDash([3, 4]);
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.strokeStyle = 'rgba(222, 185, 138, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(ex, ey, 6.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 224, 138, 0.78)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FFE08A';
      ctx.fill();
      ctx.restore();
    }

    // 1. Live pinch-closeness progress ring (or crisp locked bead!)
    const isLocked = Boolean(uiSnap) || isSnappedToClay;
    const outerR = isLocked ? 12 : hand.isPinching || isPotteryGlazePoint ? 11 : 16 - hand.pinchStrength * 4;
    if (isLocked) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR + 4, 0, Math.PI * 2);
      ctx.strokeStyle = isGlazeActive ? activeDotColor : 'rgba(255, 224, 138, 0.35)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.strokeStyle = isLocked || isNearMouthDrop || isPotteryGlazePoint ? activeDotColor : 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = isLocked || isNearMouthDrop || isPotteryGlazePoint ? 2.5 : 1.5;
    ctx.stroke();

    if (!isLocked && !isPotteryGlazePoint && hand.pinchStrength > 0.08) {
      ctx.beginPath();
      ctx.arc(cx, cy, outerR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hand.pinchStrength);
      ctx.strokeStyle = activeDotColor;
      ctx.lineWidth = hand.isPinching ? 3 : 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // 2. Crisp center dot
    ctx.beginPath();
    ctx.arc(cx, cy, isLocked || isNearMouthDrop || hand.isPinching || isPotteryGlazePoint ? 4.8 : 3, 0, Math.PI * 2);
    ctx.fillStyle = activeDotColor;
    ctx.fill();

    // 3. Floating Gesture State Pill right beside the dot — opens away from vessel/dock edges!
    const stateLabel = formatHandStatePill(hand, gestureCtx, uiSnap, snap, arrVis, activePinchCount);
    const pillFont = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.font = pillFont;
    const textW = ctx.measureText(stateLabel).width;
    const padX = 10;
    const pillW = textW + padX * 2;
    const pillH = 26;

    const preferLeft = uiSnap ? cx > w * 0.5 : snap ? snap.side < 0 : cx > w * 0.65;
    let px = preferLeft ? cx - 22 - pillW : cx + 22;
    if (px < 12) px = cx + 22;
    if (px + pillW > w - 12) px = cx - 22 - pillW;
    let py = cy - pillH * 0.5;
    if (py < 12) py = 12;
    if (py + pillH > h - 12) py = h - 12 - pillH;

    const highlighted = isLocked || isNearMouthDrop || hand.isPinching || isPotteryGlazePoint;
    ctx.fillStyle = highlighted ? 'rgba(32, 24, 18, 0.92)' : 'rgba(22, 26, 32, 0.78)';
    roundRect(ctx, px, py, pillW, pillH, 13);
    ctx.fill();

    ctx.strokeStyle = highlighted ? activeDotColor : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = highlighted ? 1.6 : 1;
    roundRect(ctx, px, py, pillW, pillH, 13);
    ctx.stroke();

    ctx.fillStyle = highlighted ? '#FFF7E4' : '#F4EFE8';
    ctx.textBaseline = 'middle';
    ctx.fillText(stateLabel, px + padX, py + pillH * 0.5 + 0.5);

    ctx.restore();
  }
}

function formatHandStatePill(
  hand: TrackedHand,
  ctx: CursorGestureContext,
  uiSnap?: UiButtonSnap,
  snap?: HandSnapVisual,
  arrVis?: ArrangeCursorVisual | null,
  activePinchCount = 0,
): string {
  const sideTag = !hand.isVirtual ? (hand.handedness === 'Left' ? '左手' : '右手') : '';

  if (uiSnap) {
    if (ctx.stageMode === 'arrange') {
      return hand.isPinching ? `🤏 已选 · ${uiSnap.label}` : `🧲 捏住选花 · ${uiSnap.label}`;
    }
    return hand.isPinching
      ? `🤏 已吸附选中 · ${uiSnap.label}`
      : `🧲 吸附「${uiSnap.label}」· 捏合确认`;
  }

  // Stage 2: Flower arrangement mode
  if (ctx.stageMode === 'arrange') {
    if (arrVis?.holdingFlowerName) {
      if (arrVis.snappedToMouth) {
        return hand.isPinching
          ? `🌿 松手吸附插入「${arrVis.holdingFlowerName}」`
          : `🌿 捏合/点击吸附插入「${arrVis.holdingFlowerName}」`;
      }
      return hand.isPinching
        ? `🤏 拖向瓶口 · 「${arrVis.holdingFlowerName}」`
        : `🌿 移至瓶口放入「${arrVis.holdingFlowerName}」`;
    }
    if (arrVis?.draggingStemName) {
      if (arrVis.pullingOut) {
        return `⬇️ 向下拔出「${arrVis.draggingStemName}」`;
      }
      return `🤏 调整「${arrVis.draggingStemName}」方向与高低`;
    }
    if (arrVis?.hoveredStemName) {
      return `✋ 捏住调整「${arrVis.hoveredStemName}」`;
    }
    return '🌿 选右侧花材放入瓶中 · 捏住已插枝可微调';
  }

  // Stage 3: 3D Showcase inspection mode!
  if (ctx.stageMode === 'inspect') {
    if (hand.isPinching) {
      return sideTag ? `🤏 ${sideTag}捏住 · 360° 转动瓶花` : '🤏 捏住拖动 · 360° 转动欣赏';
    }
    return sideTag ? `🖐 ${sideTag}张开 · 捏住转动展示` : '🖐 捏住拖动 · 360° 欣赏作品';
  }

  if (ctx.stageMode === 'photo') {
    if (activePinchCount >= 2 && hand.isPinching) {
      return '👐 双手捏合 · 缩放器花大小';
    }
    if (hand.isPinching) {
      return sideTag ? `🤏 ${sideTag}捏住 · 调整器花方向` : '🤏 捏住拖动 · 调整器花方向';
    }
    if (!hand.isVirtual && hand.isOpenPalm) {
      return '🖐 掌心已托住器花 · 可随时拍照留影';
    }
    return '🤏 捏住调方向 · 双手捏住可缩放';
  }

  if (ctx.stageMode === 'review') {
    return '✨ 雅集留影笺已生成 · 可保存或支持开源';
  }

  // Snapped directly onto the 3D clay edge/surface!
  if (snap?.snapped) {
    if (snap.mode === 'sculpt') {
      const actionWord =
        snap.pullDir > 0 ? '向外拉宽' : snap.pullDir < 0 ? '向内收窄' : '贴壁修型';
      return sideTag ? `🤏 ${sideTag}贴壁 · ${actionWord}` : `🤏 贴壁拉坯 · ${actionWord}`;
    }
    const gName = ctx.activeGlazeName || '釉色';
    return sideTag ? `☝️ ${sideTag}接触陶身 · 上「${gName}」` : `☝️ 接触陶身 · 上「${gName}」`;
  }

  if (snap?.magneticPreview) {
    if (!hand.isVirtual) {
      return `🖐 ${sideTag}靠近瓶壁 · 捏合吸附拉坯`;
    }
    return '🖐 靠近瓶壁 · 按住吸附拉坯';
  }

  // Camera mode distinct hand shapes when away from the clay
  if (!hand.isVirtual) {
    if (hand.isPinching) {
      return `🤏 ${sideTag}捏合 · 靠近瓶身拉坯`;
    }
    if (hand.gesture === 'point') {
      const gName = ctx.activeGlazeName || '釉色';
      return `☝️ ${sideTag}蘸「${gName}」· 触碰陶器上色`;
    }
    if (hand.isFist) {
      return `✊ ${sideTag}握拳 · 休息中`;
    }
    return `🖐 ${sideTag}张开 · 捏合拉坯 / 伸食指上色`;
  }

  if (hand.isPinching) {
    if (ctx.activeModeLabel === '上釉') {
      const gName = ctx.activeGlazeName || '釉色';
      return `☝️ 未碰到陶器 · 移到陶身再上「${gName}」`;
    }
    return `🤏 捏合 · ${ctx.activeModeLabel}中`;
  }
  return ctx.activeModeLabel === '上釉'
    ? '☝️ 移到陶器表面 · 按住触碰上色'
    : '🖐 张开 · 移向瓶壁吸附拉坯';
}

function drawSkeletonLines(
  ctx: CanvasRenderingContext2D,
  hand: TrackedHand,
  w: number,
  h: number,
  color: string,
  opacity: number,
): void {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    const pa = hand.landmarks[a];
    const pb = hand.landmarks[b];
    ctx.moveTo(pa.x * w, pa.y * h);
    ctx.lineTo(pb.x * w, pb.y * h);
  }
  ctx.stroke();

  // Highlight thumb tip (4) and index tip (8) extra brightly so pinch is visually crystal clear!
  for (let i = 0; i < hand.landmarks.length; i++) {
    const p = hand.landmarks[i];
    const isPinchFinger = i === 4 || i === 8;
    ctx.fillStyle = isPinchFinger && hand.isPinching ? '#FFE08A' : isPinchFinger ? '#FFFFFF' : color;
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, isPinchFinger ? 4 : 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
