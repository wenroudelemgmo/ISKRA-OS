// 克制型加密终端机械继电器与低通电传音效引擎
// 仅保留唯一低频干脆机械微动采样（Kenney CC0 click_002.wav）并结合 Web Audio 二级低通滤波（<1.8kHz）合成，
// 彻底移除高频尖啸、游戏琶音与未滤波方波/锯齿波，杜绝窗口操作与界面装饰杂音。

export type SoundId =
  | 'click'
  | 'tick'
  | 'switch'
  | 'select'
  | 'confirm'
  | 'pressPublish'
  | 'turnAdvance'
  | 'alert'
  | 'raidAlert';

const MECHANICAL_CLICK_WAV = '/audio/click_002.wav';

// 声学信号链常数（确保全链路能量严格收敛于温暖低中频，无 >1.8kHz 尖刺）
const MASTER_LPF_HZ = 1750;
const MASTER_LPF_Q = 0.707;
const TACTILE_LPF_HZ = 1450;
const TACTILE_LPF_Q = 0.7;
const EVENT_LPF_HZ = 1200;
const EVENT_LPF_Q = 0.65;

// 按对数响度分级（默认 3 档 ≈ -5.7 dB，安静耐听、不刺耳）
const VOLUME_STEPS = [0, 0.16, 0.32, 0.52, 0.72, 0.92] as const;
const AUDIO_PREF_KEY = 'iskra_os_audio_v6';

const TACTILE_IDS = new Set<SoundId>(['click', 'tick', 'switch', 'select']);
const GLOBAL_TACTILE_DEBOUNCE_MS = 35;
const PER_ID_DEBOUNCE_MS: Record<SoundId, number> = {
  tick: 42,
  click: 55,
  select: 55,
  switch: 60,
  confirm: 120,
  pressPublish: 150,
  turnAdvance: 150,
  alert: 140,
  raidAlert: 180,
};

class SoundManager {
  private muted = false;
  private volumeLevel = 3; // 0..5（默认 3 档 = 0.52，克制清晰）
  private lastPlayedAt: Partial<Record<SoundId, number>> = {};
  private lastTactileAt = 0;
  private lastAnyPlayedAt = 0;

  private ctx: AudioContext | null = null;
  private tactileBus: GainNode | null = null;
  private eventBus: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  private clickBuffer: AudioBuffer | null = null;
  private loadingClick: Promise<AudioBuffer | null> | null = null;
  private loadFailed = false;
  private preloaded = false;
  private unlocked = false;

  constructor() {
    this.restorePrefs();
    if (typeof window !== 'undefined') {
      const unlockOnce = () => {
        this.unlock();
      };
      window.addEventListener('pointerdown', unlockOnce, { capture: true, passive: true });
      window.addEventListener('keydown', unlockOnce, { capture: true, passive: true });
      // 全局兜底按钮点击音效：补全所有未显式绑定语义音效的常规按钮/标签页/筛选项，同时严格保持窗口最小化/关闭/最大化与显式静音控件静默，绝不双响。
      window.addEventListener('click', (ev) => {
        if (this.isMuted()) return;
        const target = ev.target as HTMLElement | null;
        if (!target || typeof target.closest !== 'function') return;
        if (target.closest('[data-sfx="none"], .win-ctrl-btn, .taskbar-btn')) return;
        const interactive = target.closest(
          'button, [role="button"], .tab-btn, .step-btn, .choice-btn, .retro-btn, .start-menu-item, .start-menu-btn, .step-chip-btn, .volume-pip-btn, .country-card',
        ) as HTMLElement | null;
        if (!interactive) return;
        if (
          (interactive as HTMLButtonElement).disabled ||
          interactive.getAttribute('aria-disabled') === 'true'
        ) {
          return;
        }
        if (performance.now() - this.lastAnyPlayedAt < 75) return;
        const isLightControl = interactive.matches('.tab-btn, .step-btn, .volume-pip-btn');
        this.play(isLightControl ? 'tick' : 'click');
      });
    }
  }

  private restorePrefs(): void {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(AUDIO_PREF_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { muted?: boolean; volumeLevel?: number };
      if (typeof parsed.muted === 'boolean') this.muted = parsed.muted;
      if (typeof parsed.volumeLevel === 'number' && parsed.volumeLevel >= 0 && parsed.volumeLevel <= 5) {
        this.volumeLevel = Math.round(parsed.volumeLevel);
      }
    } catch {
      // 忽略本地存储异常
    }
  }

  private savePrefs(): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(AUDIO_PREF_KEY, JSON.stringify({ muted: this.muted, volumeLevel: this.volumeLevel }));
    } catch {
      // 忽略本地存储异常
    }
  }

  private effectiveMaster(): number {
    if (this.muted || this.volumeLevel <= 0) return 0;
    return VOLUME_STEPS[this.volumeLevel] ?? 0.52;
  }

  public isMuted(): boolean {
    return this.muted || this.volumeLevel === 0;
  }

  public getVolumeLevel(): number {
    return this.muted ? 0 : this.volumeLevel;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (!muted && this.volumeLevel === 0) this.volumeLevel = 3;
    this.syncMasterGain();
    this.savePrefs();
  }

  public toggleMute(): boolean {
    if (this.isMuted()) {
      this.muted = false;
      if (this.volumeLevel === 0) this.volumeLevel = 3;
    } else {
      this.muted = true;
    }
    this.syncMasterGain();
    this.savePrefs();
    return this.isMuted();
  }

  public setVolumeLevel(level: number): number {
    const next = Math.max(0, Math.min(5, Math.round(level)));
    this.volumeLevel = next;
    this.muted = next === 0;
    this.syncMasterGain();
    this.savePrefs();
    return this.getVolumeLevel();
  }

  public setVolume(v: number): void {
    const level = Math.round(Math.max(0, Math.min(1, v)) * 5);
    this.setVolumeLevel(level);
  }

  private syncMasterGain(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this.effectiveMaster(), this.ctx.currentTime);
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        const ctx = new AudioCtx();

        // 触感微动总线：低通 1450 Hz，滤除机械瞬态杂音
        const tactileBus = ctx.createGain();
        tactileBus.gain.value = 0.85;
        const tactileFilter = ctx.createBiquadFilter();
        tactileFilter.type = 'lowpass';
        tactileFilter.frequency.value = TACTILE_LPF_HZ;
        tactileFilter.Q.value = TACTILE_LPF_Q;

        // 终端事件与警报总线：低通 1200 Hz，只留厚实低中频脉冲
        const eventBus = ctx.createGain();
        eventBus.gain.value = 0.92;
        const eventFilter = ctx.createBiquadFilter();
        eventFilter.type = 'lowpass';
        eventFilter.frequency.value = EVENT_LPF_HZ;
        eventFilter.Q.value = EVENT_LPF_Q;

        // 总线级二阶巴特沃斯低通（1750 Hz 硬上限）+ 保护性限幅器（保留动态，不泵抽）
        const masterFilter = ctx.createBiquadFilter();
        masterFilter.type = 'lowpass';
        masterFilter.frequency.value = MASTER_LPF_HZ;
        masterFilter.Q.value = MASTER_LPF_Q;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 12;
        limiter.ratio.value = 6;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.06;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.effectiveMaster();

        tactileBus.connect(tactileFilter);
        tactileFilter.connect(masterFilter);
        eventBus.connect(eventFilter);
        eventFilter.connect(masterFilter);
        masterFilter.connect(limiter);
        limiter.connect(masterGain);
        masterGain.connect(ctx.destination);

        this.ctx = ctx;
        this.tactileBus = tactileBus;
        this.eventBus = eventBus;
        this.masterFilter = masterFilter;
        this.limiter = limiter;
        this.masterGain = masterGain;
      } catch {
        this.ctx = null;
        this.tactileBus = null;
        this.eventBus = null;
        this.masterFilter = null;
        this.limiter = null;
        this.masterGain = null;
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        this.unlocked = this.ctx?.state === 'running';
      }).catch(() => {});
    } else if (this.ctx.state === 'running') {
      this.unlocked = true;
    }
    this.syncMasterGain();
    return this.ctx;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.preloaded) return;
    this.preloaded = true;
    void this.loadClickBuffer(ctx);
  }

  private loadClickBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
    if (this.clickBuffer) return Promise.resolve(this.clickBuffer);
    if (this.loadingClick) return this.loadingClick;

    const promise = fetch(MECHANICAL_CLICK_WAV)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr.slice(0)) : null))
      .then((buf) => {
        if (buf) {
          this.clickBuffer = buf;
          this.loadFailed = false;
        } else {
          this.loadFailed = true;
        }
        this.loadingClick = null;
        return buf;
      })
      .catch(() => {
        this.loadFailed = true;
        this.loadingClick = null;
        return null;
      });
    this.loadingClick = promise;
    return promise;
  }

  private playHtmlClickFallback(gainVal: number): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    try {
      const el = new Audio(MECHANICAL_CLICK_WAV);
      el.volume = Math.max(0, Math.min(1, gainVal * 0.65 * this.effectiveMaster()));
      void el.play().catch(() => {});
    } catch {
      // 忽略自动播放策略拦截
    }
  }

  private jitter(base: number, span: number): number {
    return base + (Math.random() * 2 - 1) * span;
  }

  // 播放一次极短低频机械微动/继电器触点瞬态（优先使用 click_002.wav，未解码完时用低沉正弦微脉冲兜底）
  private scheduleRelayTransient(
    ctx: AudioContext,
    startOffset: number,
    gainVal: number,
    playbackRate: number,
  ): void {
    if (!this.tactileBus || ctx.state !== 'running') return;
    const t0 = ctx.currentTime + startOffset;
    if (this.clickBuffer) {
      try {
        const src = ctx.createBufferSource();
        const g = ctx.createGain();
        src.buffer = this.clickBuffer;
        src.playbackRate.setValueAtTime(playbackRate, t0);
        g.gain.setValueAtTime(gainVal, t0);
        src.connect(g);
        g.connect(this.tactileBus);
        src.start(t0);
        return;
      } catch {
        // 退回合成触点
      }
    }
    // 合成兜底：14ms 低沉阻尼机械“嗒”声（绝不带尖锐高频）
    this.scheduleTone(ctx, this.tactileBus, {
      type: 'sine',
      freqStart: Math.round(480 * playbackRate),
      freqEnd: Math.round(200 * playbackRate),
      startOffset,
      duration: 0.015,
      gain: gainVal * 0.55,
      attack: 0.002,
    });
  }

  // 播放一段平滑包络、仅用正弦或低通三角波的终端低频脉冲（零方波/锯齿波）
  private scheduleTone(
    ctx: AudioContext,
    bus: GainNode,
    opts: {
      type: 'sine' | 'triangle';
      freqStart: number;
      freqEnd?: number;
      startOffset: number;
      duration: number;
      gain: number;
      attack?: number;
      voiceLowpassHz?: number;
    },
  ): void {
    if (ctx.state !== 'running') return;
    try {
      const t0 = ctx.currentTime + opts.startOffset;
      const attack = opts.attack ?? 0.006;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(opts.freqStart, t0);
      if (opts.freqEnd !== undefined && opts.freqEnd !== opts.freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + opts.duration);
      }

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.001, opts.gain), t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + opts.duration);

      if (opts.voiceLowpassHz) {
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.setValueAtTime(opts.voiceLowpassHz, t0);
        lpf.Q.value = 0.7;
        osc.connect(lpf);
        lpf.connect(g);
      } else {
        osc.connect(g);
      }
      g.connect(bus);
      osc.start(t0);
      osc.stop(t0 + opts.duration + 0.015);
    } catch {
      // 忽略合成异常
    }
  }

  private renderSound(id: SoundId, ctx: AudioContext): void {
    if (this.isMuted() || ctx.state !== 'running' || !this.tactileBus || !this.eventBus) return;

    switch (id) {
      case 'tick':
        // 极轻电传步进微动（无音调，±4% 微幅音高防连点机械感）
        this.scheduleRelayTransient(ctx, 0, 0.24, this.jitter(0.88, 0.04));
        break;

      case 'click':
        // 克制低沉机械微动键（无音调）
        this.scheduleRelayTransient(ctx, 0, 0.3, this.jitter(0.82, 0.03));
        break;

      case 'select':
        // 稳重机械选中卡扣：机械触点 + 极短 24ms 低频阻尼底座
        this.scheduleRelayTransient(ctx, 0, 0.34, this.jitter(0.74, 0.02));
        this.scheduleTone(ctx, this.tactileBus, {
          type: 'sine',
          freqStart: 320,
          freqEnd: 240,
          startOffset: 0.002,
          duration: 0.024,
          gain: 0.09,
          attack: 0.003,
        });
        break;

      case 'switch':
        // 控制台拨动开关：低沉主触点 + 24ms 后轻回弹止动声
        this.scheduleRelayTransient(ctx, 0, 0.35, this.jitter(0.68, 0.02));
        this.scheduleRelayTransient(ctx, 0.024, 0.14, this.jitter(0.92, 0.02));
        break;

      case 'confirm':
        // 加密终端继电器吸合确认（纯四度低频沉稳双音，非游戏琶音）
        this.scheduleRelayTransient(ctx, 0, 0.32, 0.65);
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 330,
          startOffset: 0.008,
          duration: 0.058,
          gain: 0.16,
          attack: 0.005,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 440,
          startOffset: 0.072,
          duration: 0.095,
          gain: 0.17,
          attack: 0.006,
        });
        break;

      case 'pressPublish':
        // 党报头版签发锁存：双继电器触点 + 沉稳电报签发双脉冲
        this.scheduleRelayTransient(ctx, 0, 0.34, 0.62);
        this.scheduleRelayTransient(ctx, 0.044, 0.2, 0.78);
        this.scheduleTone(ctx, this.eventBus, {
          type: 'triangle',
          freqStart: 392,
          startOffset: 0.01,
          duration: 0.062,
          gain: 0.14,
          attack: 0.005,
          voiceLowpassHz: 950,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 523,
          startOffset: 0.086,
          duration: 0.11,
          gain: 0.15,
          attack: 0.006,
        });
        break;

      case 'turnAdvance':
        // 新周期加密电传收报脉冲（低频清晰、克制耐听）
        this.scheduleRelayTransient(ctx, 0, 0.28, 0.72);
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 460,
          startOffset: 0.005,
          duration: 0.05,
          gain: 0.15,
          attack: 0.005,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 580,
          startOffset: 0.078,
          duration: 0.088,
          gain: 0.16,
          attack: 0.006,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 230,
          startOffset: 0.078,
          duration: 0.072,
          gain: 0.08,
          attack: 0.006,
        });
        break;

      case 'alert':
        // 校验拦截 / 高危指令确认：低沉双钝音（≤700Hz 柔和滤波，绝不刺耳）
        this.scheduleRelayTransient(ctx, 0, 0.34, 0.58);
        this.scheduleTone(ctx, this.eventBus, {
          type: 'triangle',
          freqStart: 290,
          startOffset: 0.005,
          duration: 0.075,
          gain: 0.18,
          attack: 0.006,
          voiceLowpassHz: 700,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'triangle',
          freqStart: 220,
          startOffset: 0.095,
          duration: 0.115,
          gain: 0.19,
          attack: 0.006,
          voiceLowpassHz: 650,
        });
        break;

      case 'raidAlert':
        // 统治阶级反扑加密安全警报：深沉双脉冲 + 低频副载波（彻底替换刺耳金属撞击与锯齿波）
        this.scheduleRelayTransient(ctx, 0, 0.34, 0.55);
        this.scheduleTone(ctx, this.eventBus, {
          type: 'triangle',
          freqStart: 340,
          startOffset: 0.006,
          duration: 0.115,
          gain: 0.21,
          attack: 0.008,
          voiceLowpassHz: 650,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 170,
          startOffset: 0.006,
          duration: 0.115,
          gain: 0.12,
          attack: 0.008,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'triangle',
          freqStart: 255,
          startOffset: 0.145,
          duration: 0.165,
          gain: 0.22,
          attack: 0.008,
          voiceLowpassHz: 600,
        });
        this.scheduleTone(ctx, this.eventBus, {
          type: 'sine',
          freqStart: 128,
          startOffset: 0.145,
          duration: 0.165,
          gain: 0.13,
          attack: 0.008,
        });
        break;
    }
  }

  public play(id: SoundId): void {
    if (this.isMuted() || typeof window === 'undefined') return;
    const now = performance.now();

    // 全局防连爆（阻断快速双击或嵌套事件引发的短时多声重叠）
    const isTactile = TACTILE_IDS.has(id);
    if (isTactile && now - this.lastTactileAt < GLOBAL_TACTILE_DEBOUNCE_MS) return;

    const last = this.lastPlayedAt[id] ?? 0;
    if (now - last < PER_ID_DEBOUNCE_MS[id]) return;

    this.lastPlayedAt[id] = now;
    this.lastAnyPlayedAt = now;
    if (isTactile) this.lastTactileAt = now;

    const ctx = this.ensureContext();
    if (!ctx || !this.tactileBus || !this.eventBus) {
      if (isTactile) this.playHtmlClickFallback(id === 'tick' ? 0.24 : 0.3);
      return;
    }

    if (!this.clickBuffer && !this.loadingClick && !this.loadFailed) {
      void this.loadClickBuffer(ctx);
    }

    if (ctx.state === 'running') {
      this.renderSound(id, ctx);
    } else if (ctx.state === 'suspended') {
      // 首次用户交互解锁 AudioContext 后立即以滤波 Web Audio 路径播报，避免未滤波双响
      void ctx.resume().then(() => {
        this.unlocked = ctx.state === 'running';
        if (this.unlocked) this.renderSound(id, ctx);
      }).catch(() => {
        if (isTactile) this.playHtmlClickFallback(0.28);
      });
    }
  }

  public playTestTone(): void {
    if (this.isMuted()) this.setMuted(false);
    this.unlock();
    this.play('turnAdvance');
  }

  public getDiagnostics() {
    return {
      unlocked: this.unlocked,
      contextState: this.ctx?.state ?? 'uninitialized',
      loadedBuffers: this.clickBuffer ? 1 : 0,
      failedLoads: this.loadFailed ? 1 : 0,
      totalFiles: 1,
      volumeLevel: this.getVolumeLevel(),
      muted: this.isMuted(),
      filterCutoffHz: this.masterFilter?.frequency.value ?? MASTER_LPF_HZ,
    };
  }
}

export const soundManager = new SoundManager();
