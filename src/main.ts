import './style.css';
import { BEAUTY_PRESETS, nextBeautyPreset } from './core/beautyFilter';
import { HandTracker } from './core/handTracker';
import { drawPipSkeleton, drawStageReticle, type UiButtonSnap } from './core/handOverlay';
import { capturePolaroidDataUrl, downloadDataUrl } from './core/polaroid';
import { soundEngine } from './core/soundEngine';
import { PotteryStudioScene, type PotteryStageMode } from './scenes/potteryStudio';
import type { BeautyPreset, HandFrame } from './types';

class CraftGestureStudioApp {
  private tracker = new HandTracker();
  private activeScene: PotteryStudioScene | null = null;
  private beautyPreset: BeautyPreset = 'natural';

  private stageContainer = document.getElementById('stage-container')!;
  private stageOverlay = document.getElementById('stage-overlay') as HTMLCanvasElement;

  private arVideo = document.getElementById('ar-video') as HTMLVideoElement;
  private arBeautyGlow = document.getElementById('ar-beauty-glow')!;
  private pipCardEl = document.getElementById('pip-card')!;
  private pipVideo = document.getElementById('pip-video') as HTMLVideoElement;
  private pipBeautyGlow = document.getElementById('pip-beauty-glow')!;
  private pipSkeleton = document.getElementById('pip-skeleton') as HTMLCanvasElement;
  private pipFallback = document.getElementById('pip-fallback')!;
  private pipStatusDot = document.getElementById('pip-status-dot')!;
  private pipStatusText = document.getElementById('pip-status-text')!;
  private btnCamStart = document.getElementById('btn-camera-start')!;
  private btnCamToggle = document.getElementById('btn-camera-toggle')!;
  private btnBeauty = document.getElementById('btn-beauty')!;

  private actionDockEl = document.getElementById('action-dock')!;
  private stepBarEl = document.getElementById('step-bar')!;
  private titleEl = document.getElementById('scene-title')!;
  private subtitleEl = document.getElementById('scene-subtitle')!;
  private dockTitleEl = document.getElementById('dock-title')!;
  private submodeBar = document.getElementById('submode-bar')!;
  private dockGrid = document.getElementById('dock-grid')!;
  private metricsGrid = document.getElementById('metrics-grid')!;
  private arrangeToolsRow = document.getElementById('arrange-tools-row')!;
  private btnArrangeUndo = document.getElementById('btn-arrange-undo')!;
  private btnArrangeClear = document.getElementById('btn-arrange-clear')!;
  private btnPhoto = document.getElementById('btn-photo')!;
  private btnPhotoLabel = document.getElementById('btn-photo-label')!;
  private btnMute = document.getElementById('btn-mute')!;
  private btnReset = document.getElementById('btn-reset')!;

  private stageToastEl = document.getElementById('stage-toast')!;

  private inspectBar = document.getElementById('inspect-bar')!;
  private btnInspectPhoto = document.getElementById('btn-inspect-photo')!;

  private arConfirmBar = document.getElementById('ar-confirm-bar')!;
  private arConfirmTip = document.getElementById('ar-confirm-tip')!;
  private btnArSnap = document.getElementById('btn-ar-snap')!;
  private btnArCancel = document.getElementById('btn-ar-cancel')!;

  private polaroidModal = document.getElementById('polaroid-modal')!;
  private polaroidImg = document.getElementById('polaroid-img') as HTMLImageElement;
  private btnPolaroidSave = document.getElementById('btn-polaroid-save')!;
  private btnPolaroidClose = document.getElementById('btn-polaroid-close')!;

  private lastTime = performance.now();
  private startTime = performance.now();
  private hudSyncTimer = 0;
  private lastDockSignature = '';
  private lastSubModeSignature = '';
  private currentActiveModeLabel = '拉坯';

  // Flow phase: create -> arrange (瓶中插花) -> inspect (360°欣赏) -> preview/review (拍立得)
  private flowPhase: 'create' | 'arrange' | 'inspect' | 'preview' | 'review' = 'create';
  private latestPolaroidUrl = '';

  // Universal mid-air magnetic UI button snapping state (per hand!)
  private lockedBtnByHand = new Map<string, HTMLButtonElement>();
  private hoveredUiBtns = new Set<HTMLButtonElement>();
  private wasHandPinching = new Map<string, boolean>();
  private uiPinchCooldown = 0;

  public boot(): void {
    this.tracker.attachPointerFallback(this.stageContainer);
    this.applyBeautyPreset('natural');
    this.bindUiEvents();
    this.mountPotteryScene();
    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener(
      'wheel',
      (e) => {
        if (this.flowPhase === 'preview') {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.07 : 0.93;
          this.activeScene?.adjustPhotoScale(factor);
        }
      },
      { passive: false },
    );

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private bindUiEvents(): void {
    const unlockOnce = () => soundEngine.unlock();
    window.addEventListener('pointerdown', unlockOnce, { once: true });

    this.btnBeauty.addEventListener('click', () => {
      soundEngine.unlock();
      this.applyBeautyPreset(nextBeautyPreset(this.beautyPreset));
    });

    this.btnMute.addEventListener('click', () => {
      soundEngine.unlock();
      const next = !soundEngine.isMuted();
      soundEngine.setMuted(next);
      this.btnMute.textContent = next ? '🔇' : '🔊';
    });

    this.btnReset.addEventListener('click', () => {
      soundEngine.unlock();
      this.exitPolaroidFlow();
      this.activeScene?.reset();
      this.syncHud(true);
    });

    // 4-Step progress bar direct navigation
    this.stepBarEl.querySelectorAll<HTMLButtonElement>('.step-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        soundEngine.unlock();
        const step = btn.dataset.step as PotteryStageMode | undefined;
        if (step === 'create') this.enterCreateMode();
        else if (step === 'arrange') this.enterArrangeMode();
        else if (step === 'inspect') this.enterInspectMode();
        else if (step === 'photo') this.enterArPreview();
      });
    });

    // Primary dock CTA advances stage: create -> arrange -> inspect
    this.btnPhoto.addEventListener('click', () => {
      soundEngine.unlock();
      if (this.flowPhase === 'create') {
        this.enterArrangeMode();
      } else if (this.flowPhase === 'arrange') {
        this.enterInspectMode();
      }
    });

    this.btnArrangeUndo.addEventListener('click', () => {
      soundEngine.unlock();
      this.activeScene?.undoArrangement();
      this.syncHud(true);
    });
    this.btnArrangeClear.addEventListener('click', () => {
      soundEngine.unlock();
      this.activeScene?.requestClearFlowers();
      this.syncHud(true);
    });

    this.btnInspectPhoto.addEventListener('click', () => {
      soundEngine.unlock();
      this.enterArPreview();
    });
    this.btnArSnap.addEventListener('click', () => {
      soundEngine.unlock();
      this.capturePolaroidNow();
    });
    this.btnArCancel.addEventListener('click', () => {
      soundEngine.unlock();
      this.enterInspectMode();
    });

    this.btnCamStart.addEventListener('click', () => this.enableCamera());
    this.btnCamToggle.addEventListener('click', () => this.disableCamera());

    this.btnPolaroidSave.addEventListener('click', () => this.saveCurrentPolaroid());
    this.btnPolaroidClose.addEventListener('click', () => this.enterInspectMode());
  }

  private applyBeautyPreset(preset: BeautyPreset): void {
    this.beautyPreset = preset;
    document.body.setAttribute('data-beauty', preset);
    const cfg = BEAUTY_PRESETS[preset];
    this.btnBeauty.textContent = cfg.label;
  }

  private async enableCamera(): Promise<void> {
    soundEngine.unlock();
    this.btnCamStart.textContent = '加载模型中…';
    const ok = await this.tracker.startCamera(this.pipVideo);
    if (ok) {
      this.arVideo.srcObject = this.pipVideo.srcObject;
      this.arVideo.play().catch(() => {});
      this.pipVideo.classList.remove('hidden');
      this.pipBeautyGlow.classList.remove('hidden');
      this.pipFallback.classList.add('hidden');
      this.btnCamToggle.classList.remove('hidden');
      this.pipStatusDot.className = 'status-dot live';
      this.pipStatusText.textContent = '已识别 · 可手势操控';
    } else {
      const st = this.tracker.getStatus();
      this.btnCamStart.textContent = '重试开启摄像头';
      this.pipStatusDot.className = 'status-dot';
      this.pipStatusText.textContent = st.status === 'denied' ? '权限未授 · 鼠标体验' : '无镜头 · 鼠标体验';
    }
  }

  private disableCamera(): void {
    this.tracker.stopCamera();
    this.arVideo.srcObject = null;
    this.pipVideo.classList.add('hidden');
    this.pipBeautyGlow.classList.add('hidden');
    this.pipFallback.classList.remove('hidden');
    this.btnCamToggle.classList.add('hidden');
    this.btnCamStart.textContent = '开启摄像头';
    this.pipStatusDot.className = 'status-dot';
    this.pipStatusText.textContent = '鼠标体验';
  }

  private mountPotteryScene(): void {
    if (this.activeScene) {
      this.activeScene.unmount();
      this.activeScene = null;
    }

    document.body.setAttribute('data-scene', 'pottery');
    this.activeScene = new PotteryStudioScene();

    this.activeScene.mount(this.stageContainer);
    this.lastDockSignature = '';
    this.lastSubModeSignature = '';
    this.handleResize();
    this.syncHud(true);
  }

  private syncStepBar(activeStep: PotteryStageMode): void {
    this.stepBarEl.querySelectorAll<HTMLButtonElement>('.step-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.step === activeStep);
    });
  }

  private enterCreateMode(): void {
    if (!this.activeScene) return;
    this.flowPhase = 'create';
    this.syncStepBar('create');
    this.inspectBar.classList.add('hidden');
    this.arConfirmBar.classList.add('hidden');
    this.polaroidModal.classList.add('hidden');
    this.arVideo.classList.add('hidden');
    this.arBeautyGlow.classList.add('hidden');
    this.pipCardEl.classList.remove('hidden');
    this.actionDockEl.classList.remove('hidden');
    this.arrangeToolsRow.classList.add('hidden');
    this.activeScene.setStageMode('create');
    this.syncHud(true);
  }

  private enterArrangeMode(): void {
    if (!this.activeScene) return;
    this.flowPhase = 'arrange';
    this.syncStepBar('arrange');
    this.inspectBar.classList.add('hidden');
    this.arConfirmBar.classList.add('hidden');
    this.polaroidModal.classList.add('hidden');
    this.arVideo.classList.add('hidden');
    this.arBeautyGlow.classList.add('hidden');
    this.pipCardEl.classList.remove('hidden');
    this.actionDockEl.classList.remove('hidden');
    this.arrangeToolsRow.classList.remove('hidden');
    this.activeScene.setStageMode('arrange');
    this.syncHud(true);
  }

  private enterInspectMode(): void {
    if (!this.activeScene) return;
    this.flowPhase = 'inspect';
    this.syncStepBar('inspect');
    this.actionDockEl.classList.add('hidden');
    this.arConfirmBar.classList.add('hidden');
    this.polaroidModal.classList.add('hidden');
    this.arVideo.classList.add('hidden');
    this.arBeautyGlow.classList.add('hidden');
    this.pipCardEl.classList.remove('hidden');
    this.inspectBar.classList.remove('hidden');
    this.activeScene.setStageMode('inspect');
  }

  private enterArPreview(): void {
    if (!this.activeScene) return;
    this.flowPhase = 'preview';
    this.syncStepBar('photo');
    this.actionDockEl.classList.add('hidden');
    this.inspectBar.classList.add('hidden');
    this.pipCardEl.classList.add('hidden');
    if (this.tracker.isCameraActive()) {
      this.arVideo.classList.remove('hidden');
      this.arBeautyGlow.classList.remove('hidden');
    }
    this.activeScene.setStageMode('photo', { x: 0.5, y: 0.62 });
    this.arConfirmBar.classList.remove('hidden');
  }

  private capturePolaroidNow(): void {
    if (!this.activeScene) return;
    this.arConfirmBar.classList.add('hidden');
    soundEngine.playShutter();

    const video = this.tracker.isCameraActive() ? this.arVideo : null;
    const verdict = this.activeScene.getVerdict();
    this.latestPolaroidUrl = capturePolaroidDataUrl(
      video,
      this.activeScene.getRenderCanvas(),
      () => this.activeScene?.renderNow(),
      verdict,
      this.beautyPreset,
    );

    this.polaroidImg.src = this.latestPolaroidUrl;
    this.polaroidModal.classList.remove('hidden');
    this.flowPhase = 'review';
    soundEngine.playSuccessChime();
  }

  private saveCurrentPolaroid(): void {
    if (!this.latestPolaroidUrl) return;
    downloadDataUrl(this.latestPolaroidUrl, `器叙-雅集留影笺-${Date.now()}.png`);
    this.btnPolaroidSave.textContent = '已保存 ✓';
    window.setTimeout(() => {
      this.btnPolaroidSave.textContent = '💾 保存留影笺';
    }, 1500);
  }

  private exitPolaroidFlow(): void {
    this.enterCreateMode();
  }

  private handleResize(): void {
    const w = this.stageContainer.clientWidth || window.innerWidth;
    const h = this.stageContainer.clientHeight || window.innerHeight;
    this.activeScene?.resize(w, h);

    this.stageOverlay.width = w;
    this.stageOverlay.height = h;

    const pipRect = this.pipSkeleton.getBoundingClientRect();
    if (pipRect.width > 0 && pipRect.height > 0) {
      this.pipSkeleton.width = Math.round(pipRect.width);
      this.pipSkeleton.height = Math.round(pipRect.height);
    }
  }

  private getAccentColor(): string {
    return '#DEB98A';
  }

  private loop = (now: number): void => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    const elapsed = (now - this.startTime) / 1000;

    const frame = this.tracker.detect(now, dt);
    if (this.uiPinchCooldown > 0) this.uiPinchCooldown -= dt;

    // Universal mid-air Magnetic Button Snap + Pinch-to-Select for ALL buttons
    const { sceneFrame, uiButtonSnaps } = this.processMidAirUiPinch(frame);

    // Sync AR video native aspect ratio for pixel-accurate object-fit: cover palm snapping!
    if (this.arVideo.videoWidth > 0 && this.arVideo.videoHeight > 0) {
      this.activeScene?.setVideoAspectRatio(this.arVideo.videoWidth / this.arVideo.videoHeight);
    } else {
      this.activeScene?.setVideoAspectRatio(null);
    }

    this.activeScene?.update(dt, sceneFrame, elapsed);

    if (this.flowPhase === 'preview' && this.activeScene) {
      const ps = this.activeScene.getPhotoStatus();
      if (ps.state === 'zoom') {
        this.arConfirmTip.textContent = `👐 双手捏合缩放中（${ps.scalePct}%）· 满意后点击「确认留影」`;
      } else if (ps.state === 'rotate') {
        this.arConfirmTip.textContent = '🤏 捏住调整方向中 · 松手定格朝向，点击「确认留影」';
      } else if (ps.state === 'palm') {
        this.arConfirmTip.textContent = '🖐 已吸附掌心 · 单手捏住调方向 / 双手捏住缩放 / 点击「确认留影」';
      } else {
        this.arConfirmTip.textContent = this.tracker.isCameraActive()
          ? '🖐 摊开手掌托起器花 · 单手捏住调方向 · 双手捏住可放大缩小'
          : '按住拖动可调整器花方向 · 滚轮可缩放大小 · 点击「确认留影」';
      }
    }

    const accent = this.getAccentColor();
    const potteryGlaze = this.activeScene ? this.activeScene.getActiveGlazeInfo() : null;
    const handSnaps = this.activeScene ? this.activeScene.getHandSnaps() : undefined;
    const arrangeVisual = this.activeScene ? this.activeScene.getArrangeCursorVisual() : null;
    const stageMode =
      this.flowPhase === 'review'
        ? 'review'
        : this.activeScene
          ? this.activeScene.getStageMode()
          : 'create';
    drawPipSkeleton(this.pipSkeleton, frame, accent);
    drawStageReticle(this.stageOverlay, frame, accent, {
      sceneId: 'pottery',
      stageMode,
      activeModeLabel: this.currentActiveModeLabel,
      activeGlazeName: potteryGlaze?.name,
      activeGlazeColor: potteryGlaze?.color,
      uiButtonSnaps,
      handSnaps,
      arrangeVisual,
    });

    if (this.tracker.isCameraActive()) {
      const lost = frame.trackingLostMs > 250;
      this.pipStatusDot.className = lost ? 'status-dot lost' : 'status-dot live';
      this.pipStatusText.textContent = lost
        ? '等待手势'
        : this.flowPhase === 'inspect'
          ? '已识别 · 可捏合转动'
          : '已识别 · 手势操控中';
    }

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.1) {
      this.hudSyncTimer = 0;
      this.syncHud(false, frame.trackingLostMs > 250 && this.tracker.isCameraActive());
    }
  };

  private syncHud(force: boolean, trackingLost = false): void {
    if (!this.activeScene) return;
    const hud = this.activeScene.getHudState();

    this.titleEl.textContent = hud.title;
    this.subtitleEl.textContent = hud.subtitle;
    this.dockTitleEl.textContent = hud.dockTitle;
    this.btnPhotoLabel.textContent = hud.photoLabel;

    // Sync Clear button 2-step confirm text in arrange mode
    const clearPending = this.activeScene.isClearConfirmPending();
    this.btnArrangeClear.textContent = clearPending ? '确认清空?' : '清空花枝';
    this.btnArrangeClear.classList.toggle('confirm-danger', clearPending);

    // Derive crisp active mode word for floating cursor pill
    const activeSub = hud.subModes?.find((m) => m.active);
    this.currentActiveModeLabel =
      this.flowPhase === 'arrange' ? '插花' : activeSub?.id === 'glaze' ? '上釉' : '拉坯';

    // Show transient toast ONLY when an explicit flash event or tracking-lost notice occurs (hidden when idle!)
    const toastMsg =
      trackingLost
        ? '手部未识别 · 请将手移回镜头画面内'
        : this.flowPhase === 'create' || this.flowPhase === 'arrange'
          ? this.activeScene.getActiveFlashToast()
          : null;
    if (toastMsg) {
      this.stageToastEl.textContent = toastMsg;
      this.stageToastEl.classList.remove('hidden');
    } else {
      this.stageToastEl.classList.add('hidden');
    }

    const subModes = hud.subModes ?? [];
    const subSig = subModes.map((m) => `${m.id}:${m.label}:${m.active}`).join('|');
    if (force || subSig !== this.lastSubModeSignature) {
      this.lastSubModeSignature = subSig;
      this.submodeBar.innerHTML = '';
      for (const sm of subModes) {
        const btn = document.createElement('button');
        btn.className = `submode-btn${sm.active ? ' active' : ''}`;
        btn.textContent = sm.label;
        btn.addEventListener('click', () => {
          soundEngine.unlock();
          this.activeScene?.handleSubMode(sm.id);
          this.syncHud(true);
        });
        this.submodeBar.appendChild(btn);
      }
    }

    const dockSig = hud.dockItems
      .map((i) => `${i.id}:${i.label}:${i.active}:${i.disabled ?? false}:${i.badge ?? ''}`)
      .join('|');
    if (force || dockSig !== this.lastDockSignature) {
      this.lastDockSignature = dockSig;
      this.dockGrid.innerHTML = '';
      for (const item of hud.dockItems) {
        const btn = document.createElement('button');
        const isFlowerCard = Boolean(item.svg);
        btn.className = `dock-tile${isFlowerCard ? ' flower-card' : ''}${item.active ? ' active' : ''}`;
        btn.dataset.actionId = item.id;
        btn.disabled = Boolean(item.disabled);

        if (isFlowerCard && item.svg) {
          const dotsMarkup = item.colors
            ? `<span class="flower-color-dot" style="background:${item.colors[0]}"></span><span class="flower-color-dot" style="background:${item.colors[1]}"></span>`
            : '';
          const badgeMarkup = item.badge ? `<span class="flower-badge">${item.badge}</span>` : '';
          btn.innerHTML = `${badgeMarkup}<div class="flower-svg-wrap">${item.svg}</div><div class="flower-meta-row">${dotsMarkup}<span class="dock-tile-label">${item.label}</span></div>`;
          // Support seamless mouse/touch press-and-drag straight from flower card into the vase!
          btn.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0 || btn.disabled) return;
            soundEngine.unlock();
            this.tracker.setVirtualDragActive(true, ev.clientX, ev.clientY);
            this.activeScene?.startFlowerDrag(item.id, true);
            this.syncHud(true);
          });
        } else {
          const iconMarkup =
            item.icon === '●' && item.color
              ? `<span class="glaze-swatch" style="background:${item.color}"></span>`
              : `<span class="dock-tile-icon">${item.icon}</span>`;
          btn.innerHTML = `${iconMarkup}<span class="dock-tile-label">${item.label}</span>`;
        }
        btn.addEventListener('click', () => {
          soundEngine.unlock();
          this.activeScene?.handleDockAction(item.id);
          this.syncHud(true);
        });
        this.dockGrid.appendChild(btn);
      }
    }

    this.metricsGrid.innerHTML = hud.metrics
      .map(
        (m) => `
      <div class="metric-item${m.danger ? ' danger' : ''}">
        <div class="metric-label">${m.label}</div>
        <div class="metric-value">${m.value}</div>
      </div>`,
      )
      .join('');
  }

  /**
   * Universal magnetic UI button snapping & Thumb+Index Pinch selection:
   * - Real hands: generous 16px magnetic capture radius + 28px sticky lock hysteresis so cursor
   *   locks steadily onto button center and never jitters/drifts while pinching!
   * - Virtual mouse: locks cleanly to button center when directly over any button.
   */
  private processMidAirUiPinch(frame: HandFrame): {
    sceneFrame: HandFrame;
    uiButtonSnaps: Map<string, UiButtonSnap>;
  } {
    const uiButtonSnaps = new Map<string, UiButtonSnap>();

    if ((!frame.isVirtualMode && frame.trackingLostMs > 180) || frame.hands.length === 0) {
      this.lockedBtnByHand.clear();
      this.syncHoveredButtons(new Set());
      return { sceneFrame: frame, uiButtonSnaps };
    }

    // While actively pinch-dragging a flower out of the palette toward the vase, do NOT snag/mask the hand on side buttons!
    const draggingFlowerNow = Boolean(this.activeScene?.isActivelyDraggingFlower());
    if (draggingFlowerNow) {
      this.lockedBtnByHand.clear();
      this.syncHoveredButtons(new Set());
      return { sceneFrame: frame, uiButtonSnaps };
    }

    const visibleButtons = this.getVisibleButtons();
    const nextHovered = new Set<HTMLButtonElement>();
    const maskedHandIds = new Set<number>();
    const seenKeys = new Set<string>();

    for (const hand of frame.hands) {
      const key = `${hand.handedness}-${hand.id}`;
      seenKeys.add(key);

      const prevPinch = this.wasHandPinching.get(key) ?? false;
      this.wasHandPinching.set(key, hand.isPinching);

      const clientX = hand.pinchPoint.x * window.innerWidth;
      const clientY = hand.pinchPoint.y * window.innerHeight;

      const prevLocked = this.lockedBtnByHand.get(key) ?? null;
      const btn = this.findMagneticButton(
        clientX,
        clientY,
        visibleButtons,
        prevLocked,
        Boolean(hand.isVirtual),
      );

      if (btn) {
        this.lockedBtnByHand.set(key, btn);
        nextHovered.add(btn);
        maskedHandIds.add(hand.id);

        const rect = btn.getBoundingClientRect();
        const label = (btn.innerText || btn.getAttribute('aria-label') || '按钮')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 10);

        uiButtonSnaps.set(key, {
          label,
          centerPos: {
            x: (rect.left + rect.width * 0.5) / Math.max(1, window.innerWidth),
            y: (rect.top + rect.height * 0.5) / Math.max(1, window.innerHeight),
          },
        });

        // Camera hands click/grab buttons via thumb+index pinch edge!
        if (!hand.isVirtual) {
          const justPinched = hand.isPinching && !prevPinch;
          if (justPinched && this.uiPinchCooldown <= 0) {
            this.uiPinchCooldown = 0.34;
            btn.classList.add('hand-pinch-click');
            window.setTimeout(() => btn.classList.remove('hand-pinch-click'), 180);
            if (btn.classList.contains('flower-card') && btn.dataset.actionId) {
              soundEngine.unlock();
              this.activeScene?.startFlowerDrag(btn.dataset.actionId, true);
              this.syncHud(true);
            } else {
              btn.click();
            }
          }
        }
      } else {
        this.lockedBtnByHand.delete(key);
      }
    }

    for (const k of Array.from(this.lockedBtnByHand.keys())) {
      if (!seenKeys.has(k)) this.lockedBtnByHand.delete(k);
    }

    this.syncHoveredButtons(nextHovered);

    if (maskedHandIds.size === 0) return { sceneFrame: frame, uiButtonSnaps };
    return {
      sceneFrame: {
        ...frame,
        hands: frame.hands.map((h) => (maskedHandIds.has(h.id) ? { ...h, isPinching: false } : h)),
      },
      uiButtonSnaps,
    };
  }

  private getVisibleButtons(): HTMLButtonElement[] {
    const all = Array.from(document.querySelectorAll('button')) as HTMLButtonElement[];
    return all.filter((b) => {
      if (b.disabled || b.offsetParent === null) return false;
      const r = b.getBoundingClientRect();
      return r.width > 4 && r.height > 4;
    });
  }

  private rectEdgeDistance(x: number, y: number, r: DOMRect): number {
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    return Math.hypot(dx, dy);
  }

  private findMagneticButton(
    x: number,
    y: number,
    buttons: HTMLButtonElement[],
    prevLocked: HTMLButtonElement | null,
    isVirtual: boolean,
  ): HTMLButtonElement | null {
    const captureRadius = isVirtual ? 0 : 16;
    const stickyRadius = isVirtual ? 0 : 28;

    let insideBest: HTMLButtonElement | null = null;
    let insideCenterDist = Infinity;
    let nearBest: HTMLButtonElement | null = null;
    let nearEdgeDist = captureRadius;

    for (const btn of buttons) {
      const r = btn.getBoundingClientRect();
      const edgeD = this.rectEdgeDistance(x, y, r);
      if (edgeD === 0) {
        const cDist = Math.hypot(x - (r.left + r.width * 0.5), y - (r.top + r.height * 0.5));
        if (cDist < insideCenterDist) {
          insideCenterDist = cDist;
          insideBest = btn;
        }
      } else if (edgeD <= nearEdgeDist) {
        nearEdgeDist = edgeD;
        nearBest = btn;
      }
    }

    // Direct hit inside a button always wins cleanly
    if (insideBest) return insideBest;

    // Sticky magnetic lock keeps the previously locked button steady against minor hand tremor
    if (prevLocked && buttons.includes(prevLocked)) {
      const prevDist = this.rectEdgeDistance(x, y, prevLocked.getBoundingClientRect());
      if (prevDist <= stickyRadius) {
        return prevLocked;
      }
    }

    return nearBest;
  }

  private syncHoveredButtons(next: Set<HTMLButtonElement>): void {
    for (const prev of this.hoveredUiBtns) {
      if (!next.has(prev)) prev.classList.remove('hand-hover');
    }
    for (const b of next) {
      if (!this.hoveredUiBtns.has(b)) b.classList.add('hand-hover');
    }
    this.hoveredUiBtns = next;
  }
}

const app = new CraftGestureStudioApp();
app.boot();
