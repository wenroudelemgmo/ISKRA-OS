/// <reference types="vite/client" />
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SimulationStage } from '@data/schema/data_contract';
import { PHASE_THEME_CONFIG, themeStyle, type Archive } from '../phaseThemes';
import { prefersReducedMotion } from './WindowFrame';
import { soundManager } from '../audio/soundManager';

declare global {
  interface Window {
    __previewPhaseTransition?: (from: SimulationStage, to: SimulationStage) => void;
    __previewPhaseTheme?: (id?: SimulationStage) => void;
  }
}

const cues = { phase_switch: 'switch', terminal_tick: 'tick', confirm: 'confirm' } as const;
function onPlaySfx(id: keyof typeof cues) {
  soundManager.play(cues[id]);
}

type Props = { archive: Archive; date: string; onReveal: () => void; onFinish: () => void };

export function PhaseTransitionOverlay({ archive, date, onReveal, onFinish }: Props) {
  const theme = PHASE_THEME_CONFIG[archive.to];
  const lines = theme.bootLogs(archive);
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<'boot' | 'ready' | 'exit'>(() => prefersReducedMotion() ? 'ready' : 'boot');
  const [count, setCount] = useState(0);
  const ready = mode !== 'boot';

  useLayoutEffect(() => {
    const panel = dialog.current!;
    panel.showModal();
    return () => panel.close();
  }, []);
  useLayoutEffect(() => {
    if (mode === 'ready') confirm.current?.focus();
  }, [mode]);

  useEffect(() => {
    if (mode !== 'boot') return;
    const timers = [window.setTimeout(() => onPlaySfx('phase_switch'), 0)];
    for (let i = 0; i < lines.length; i++) {
      timers.push(window.setTimeout(() => {
        setCount(i + 1);
        onPlaySfx('terminal_tick');
      }, 240 + i * 120));
    }
    timers.push(window.setTimeout(() => setMode('ready'), 2200));
    return () => timers.forEach(window.clearTimeout);
  }, [mode, lines.length]);

  // If the OS disables animation during the reveal, animationend will not fire.
  useEffect(() => {
    if (mode !== 'exit') return;
    const timer = window.setTimeout(onFinish, 320);
    return () => window.clearTimeout(timer);
  }, [mode, onFinish]);

  function advance() {
    if (!ready) return setMode('ready');
    if (mode === 'exit') return;
    onPlaySfx('confirm');
    onReveal();
    if (prefersReducedMotion()) onFinish();
    else setMode('exit');
  }

  return <dialog ref={dialog} className="phase-terminal" data-mode={mode} style={themeStyle(theme)}
    aria-label="时期交接" onCancel={e => e.preventDefault()}
    onAnimationEnd={e => { if (mode === 'exit' && e.animationName === 'phaseReveal') onFinish(); }}
    onKeyDown={e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) advance();
      }
    }}
    onClick={() => { if (!ready) advance(); }}>
    <div className="phase-file">
      <header>ISKRA-OS  /  {archive.preview ? '模拟交接 · 不写入案卷' : '机要值班记录'}  /  {archive.to.toUpperCase()}</header>
      <pre>{lines.slice(0, ready ? lines.length : count).join('\n')}</pre>
      {ready ? <section>
        <div>{archive.preview ? '预览基准' : '第 ' + (archive.turn + 1) + ' 期'}　{date}</div>
        <h1>{theme.bannerTag}</h1>
        <strong>{theme.directiveText}</strong>
        <p>{theme.modules}</p>
        <button type="button" ref={confirm} className="retro-btn" data-sfx="none" onClick={advance}>
          [ 确认接管 / 进入新阶段 ]
        </button>
      </section> : <footer>单击任意处或按 Enter / Space 跳过自检</footer>}
    </div>
  </dialog>;
}
