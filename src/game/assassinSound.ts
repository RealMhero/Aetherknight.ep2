import { ASSASSIN_SKILLS_BY_ID } from './assassinSkillConfig';
import { playPhaseSfx, playSfx, soundManager } from './soundManager';

function clampPan(pan: number): number {
  return Math.max(-0.92, Math.min(0.92, pan));
}

function createStereoDestination(
  ctx: AudioContext,
  out: AudioNode,
  pan: number,
): AudioNode {
  if (typeof ctx.createStereoPanner !== 'function') return out;
  const panner = ctx.createStereoPanner();
  panner.pan.value = clampPan(pan);
  panner.connect(out);
  return panner;
}

function scheduleTone(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    type: OscillatorType;
    startFreq: number;
    endFreq: number;
    startTime: number;
    duration: number;
    gain: number;
    attack?: number;
  },
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = opts.type;
  osc.frequency.setValueAtTime(Math.max(24, opts.startFreq), opts.startTime);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(24, opts.endFreq),
    opts.startTime + opts.duration,
  );

  const atk = Math.min(opts.attack ?? 0.008, opts.duration * 0.35);
  env.gain.setValueAtTime(0.0001, opts.startTime);
  env.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), opts.startTime + atk);
  env.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  osc.connect(env);
  env.connect(dest);
  osc.start(opts.startTime);
  osc.stop(opts.startTime + opts.duration + 0.02);
}

function scheduleNoiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  opts: {
    startTime: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    freqStart: number;
    freqEnd: number;
    q?: number;
  },
): void {
  const sampleCount = Math.max(256, Math.floor(ctx.sampleRate * opts.duration));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.value = opts.q ?? 2.2;
  filter.frequency.setValueAtTime(Math.max(40, opts.freqStart), opts.startTime);
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(40, opts.freqEnd),
    opts.startTime + opts.duration,
  );

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, opts.startTime);
  env.gain.linearRampToValueAtTime(Math.max(0.0005, opts.gain), opts.startTime + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.start(opts.startTime);
  src.stop(opts.startTime + opts.duration + 0.02);
}

/**
 * Snappy dual-dagger metallic slice (Human Form basic 3-hit combo).
 */
export function playAssassinDaggerAttack(
  comboStep: number,
  isCrit = false,
  pan = 0,
  atten = 1,
): void {
  const step = Math.max(1, Math.min(3, Math.round(comboStep)));
  playSfx(
    step >= 3 || isCrit ? 'dual_sword_crit_slash' : 'dual_sword_slash_fast',
    {
      volume: (step >= 3 ? 0.72 : 0.62) * atten,
      pan,
      playbackRate: 1.09 + (step - 1) * 0.03,
      cooldownMs: 40,
    },
  );

  const bus = soundManager.getSynthBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const dest = createStereoDestination(ctx, out, pan);
  const t0 = ctx.currentTime + 0.015;
  const vol = (isCrit ? 0.16 : 0.11) * atten;

  scheduleNoiseBurst(ctx, dest, {
    startTime: t0,
    duration: step === 3 ? 0.17 : 0.12,
    gain: vol * 0.9,
    filterType: 'bandpass',
    freqStart: step === 2 ? 3200 : 2600,
    freqEnd: 920,
    q: 2.8,
  });
  scheduleTone(ctx, dest, {
    type: 'triangle',
    startFreq: 1480 + step * 210,
    endFreq: 420,
    startTime: t0,
    duration: 0.085,
    gain: vol * 0.55,
  });
}

/**
 * Savage shadow-wolf claw slash SFX for Wolf Shadow Form 3-hit combo.
 */
export function playWolfClawSound(
  comboStep: number,
  pan = 0,
  atten = 1,
): void {
  const step = Math.max(1, Math.min(3, Math.round(comboStep)));
  playSfx(step === 3 ? 'dual_sword_crit_strike' : 'dual_sword_crit_slash', {
    volume: (step === 3 ? 0.82 : 0.70) * atten,
    pan,
    playbackRate: step === 3 ? 0.9 : 0.96,
    cooldownMs: 42,
  });
  if (step === 3) {
    playSfx('impact_snap_hit', {
      volume: 0.68 * atten,
      pan,
      delayMs: 70,
      bypassCategoryCooldown: true,
    });
  }

  const bus = soundManager.getSynthBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const dest = createStereoDestination(ctx, out, pan);
  const t0 = ctx.currentTime + 0.01;
  const vol = (step === 3 ? 0.19 : 0.14) * atten;

  // Low guttural wolf claw rip
  scheduleTone(ctx, dest, {
    type: 'sawtooth',
    startFreq: step === 3 ? 175 : 145 + step * 18,
    endFreq: 52,
    startTime: t0,
    duration: step === 3 ? 0.24 : 0.15,
    gain: vol * 0.7,
  });
  // Sharp triple-claw air tear
  scheduleNoiseBurst(ctx, dest, {
    startTime: t0 + 0.01,
    duration: step === 3 ? 0.21 : 0.14,
    gain: vol * 0.95,
    filterType: 'bandpass',
    freqStart: 2200 + step * 280,
    freqEnd: 520,
    q: 1.9,
  });
}

/**
 * Wolf Shadow transformation howl + shadow ignition burst.
 */
export function playWolfTransformSound(
  toWolf: boolean,
  pan = 0,
  atten = 1,
): void {
  if (toWolf) {
    playSfx('transform_demonic', {
      volume: 0.88 * atten,
      pan,
      cooldownMs: 200,
    });
    playSfx('monster_skill_roar', {
      volume: 0.66 * atten,
      pan,
      delayMs: 95,
      duration: 0.82,
      playbackRate: 0.94,
      bypassCategoryCooldown: true,
    });
  } else {
    playSfx('slide_dash_scuff', {
      volume: 0.56 * atten,
      pan,
      playbackRate: 0.92,
    });
  }

  const bus = soundManager.getSynthBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const dest = createStereoDestination(ctx, out, pan);
  const t0 = ctx.currentTime + 0.02;

  if (toWolf) {
    // Sub-bass wolf howl + crimson shadow burst
    scheduleTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 130,
      endFreq: 215,
      startTime: t0,
      duration: 0.28,
      gain: 0.15 * atten,
    });
    scheduleTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 215,
      endFreq: 78,
      startTime: t0 + 0.28,
      duration: 0.42,
      gain: 0.13 * atten,
    });
    scheduleNoiseBurst(ctx, dest, {
      startTime: t0,
      duration: 0.45,
      gain: 0.14 * atten,
      filterType: 'lowpass',
      freqStart: 1800,
      freqEnd: 260,
    });
  } else {
    scheduleNoiseBurst(ctx, dest, {
      startTime: t0,
      duration: 0.24,
      gain: 0.09 * atten,
      filterType: 'highpass',
      freqStart: 1400,
      freqEnd: 420,
    });
  }
}

/**
 * Plays layered Assassin human/wolf skill audio keyed by skillId and optional animation beat.
 */
export function playAssassinSkillSoundById(
  skillId: string,
  beat = 'ass_hit',
  pan = 0,
  atten = 1,
): void {
  const skill = ASSASSIN_SKILLS_BY_ID[skillId];
  const isWolfSkill = skill?.form === 'wolf' || skillId.startsWith('assassin_wolf_');
  const isHeavy =
    beat.includes('finish') ||
    beat.includes('roar') ||
    beat.includes('vortex') ||
    beat.includes('moon') ||
    skillId === 'assassin_dagger_8' ||
    skillId === 'assassin_dagger_9' ||
    skillId === 'assassin_wolf_3' ||
    skillId === 'assassin_wolf_4';

  if (skillId === 'assassin_wolf_4' || beat === 'wolf_roar') {
    playPhaseSfx({
      windup: {
        key: 'monster_skill_roar',
        delayMs: 0,
        options: { volume: 0.88 * atten, pan, duration: 0.9, playbackRate: 0.91 },
      },
      impact: {
        key: 'lightning_storm_heavy',
        delayMs: 90,
        options: { volume: 0.82 * atten, pan, duration: 0.65, bypassCategoryCooldown: true },
      },
    });
  } else if (isWolfSkill) {
    playSfx(isHeavy ? 'dual_sword_crit_strike' : 'dual_sword_crit_slash', {
      volume: (isHeavy ? 0.88 : 0.78) * atten,
      pan,
      playbackRate: 0.92,
      cooldownMs: 36,
    });
    if (beat === 'wolf_vortex_pull' || skillId === 'assassin_wolf_3') {
      playSfx('slam_heavy_echo', {
        volume: 0.76 * atten,
        pan,
        delayMs: 65,
        duration: 0.55,
        bypassCategoryCooldown: true,
      });
    }
  } else {
    if (
      beat.includes('dash') ||
      beat.includes('blink') ||
      beat.includes('feint') ||
      beat.includes('phase')
    ) {
      playSfx('slide_dash_scuff', {
        volume: 0.72 * atten,
        pan,
        playbackRate: 1.1,
        cooldownMs: 40,
      });
    }
    playSfx(isHeavy ? 'dual_sword_crit_strike' : 'dual_sword_slash_fast', {
      volume: (isHeavy ? 0.86 : 0.76) * atten,
      pan,
      playbackRate: isHeavy ? 0.98 : 1.1,
      cooldownMs: 35,
    });
    if (skillId === 'assassin_dagger_8' || skillId === 'assassin_dagger_9') {
      playSfx('lightning_strike_bolt', {
        volume: 0.74 * atten,
        pan,
        delayMs: 70,
        duration: 0.52,
        bypassCategoryCooldown: true,
      });
    }
  }

  const bus = soundManager.getSynthBus();
  if (!bus) return;
  const { ctx, out } = bus;
  const dest = createStereoDestination(ctx, out, pan);
  const t0 = ctx.currentTime + 0.01;

  if (skillId === 'assassin_wolf_4') {
    scheduleTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 95,
      endFreq: 240,
      startTime: t0,
      duration: 0.25,
      gain: 0.17 * atten,
    });
    scheduleTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 240,
      endFreq: 58,
      startTime: t0 + 0.25,
      duration: 0.45,
      gain: 0.16 * atten,
    });
    scheduleNoiseBurst(ctx, dest, {
      startTime: t0 + 0.05,
      duration: 0.52,
      gain: 0.16 * atten,
      filterType: 'bandpass',
      freqStart: 1500,
      freqEnd: 280,
      q: 1.4,
    });
  } else if (isHeavy) {
    scheduleTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: isWolfSkill ? 160 : 210,
      endFreq: 48,
      startTime: t0,
      duration: 0.26,
      gain: 0.14 * atten,
    });
    scheduleNoiseBurst(ctx, dest, {
      startTime: t0,
      duration: 0.22,
      gain: 0.13 * atten,
      filterType: 'bandpass',
      freqStart: 2800,
      freqEnd: 460,
      q: 1.8,
    });
  } else {
    scheduleTone(ctx, dest, {
      type: 'triangle',
      startFreq: 1320,
      endFreq: 420,
      startTime: t0,
      duration: 0.09,
      gain: 0.09 * atten,
    });
    scheduleNoiseBurst(ctx, dest, {
      startTime: t0,
      duration: 0.12,
      gain: 0.10 * atten,
      filterType: 'bandpass',
      freqStart: 3100,
      freqEnd: 780,
      q: 2.3,
    });
  }
}
