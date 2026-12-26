import React, { useLayoutEffect, useRef, useState } from 'react';

export type WindowMotion = 'desktop' | 'taskbar' | 'minimize' | 'close';
export type WindowId = 'channel' | 'tasks' | 'inbox' | 'cadres' | 'press' | 'guide';

export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

export interface WindowLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  open: boolean;
  minimized: boolean;
  maximized: boolean;
  zIndex: number;
  motion?: WindowMotion;
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

interface WindowFrameProps {
  id: WindowId;
  title: string;
  icon: React.ReactNode;
  layout: WindowLayout;
  focused: boolean;
  active?: boolean;
  urgent?: boolean;
  minWidth?: number;
  minHeight?: number;
  onFocus: () => void;
  onMove: (x: number, y: number) => void;
  onResize: (x: number, y: number, w: number, h: number) => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onMotionEnd: (id: WindowId, motion: WindowMotion) => void;
  children: React.ReactNode;
}

const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export const WindowFrame: React.FC<WindowFrameProps> = ({
  id,
  title,
  icon,
  layout,
  focused,
  active = focused,
  urgent = false,
  minWidth = 310,
  minHeight = 230,
  onFocus,
  onMove,
  onResize,
  onMinimize,
  onToggleMaximize,
  onClose,
  onMotionEnd,
  children,
}) => {
  const frame = useRef<HTMLElement>(null);
  const [dragging, setDragging] = useState(false);
  const { motion } = layout;
  const leaving = motion === 'minimize' || motion === 'close';

  // 在布局提交后读取同一屏幕坐标系中的两个中心点。切换动作时取消上一段，
  // 避免快速点按任务栏时旧的收起回调把刚还原的窗口卸载。
  useLayoutEffect(() => {
    const node = frame.current;
    if (!motion || !node) return;
    const finish = () => onMotionEnd(id, motion);
    if (prefersReducedMotion() || !node.animate) {
      finish();
      return;
    }
    const anchor = motion === 'desktop' ? 'data-desktop-icon' : 'data-taskbar-key';
    const target = node.closest('.desktop-root')?.querySelector(`[${anchor}="${id}"]`)?.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    const dx = target ? target.left + target.width / 2 - rect.left - rect.width / 2 : 0;
    const dy = target ? target.top + target.height / 2 - rect.top - rect.height / 2 : 0;
    const folded = {
      opacity: 0,
      transform: motion === 'close' ? 'scale(0.95)' : `translate(${dx}px, ${dy}px) scale(0.12)`,
    };
    const full = { opacity: 1, transform: 'translate(0, 0) scale(1)' };
    const animation = node.animate(leaving ? [full, folded] : [folded, full], {
      duration: motion === 'close' ? 150 : leaving ? 210 : 240,
      easing: leaving ? 'cubic-bezier(0.4, 0, 0.2, 1)' : 'cubic-bezier(0.16, 1, 0.3, 1)',
      fill: 'both',
    });
    animation.onfinish = finish;
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [id, motion, leaving, onMotionEnd]);

  if (!layout.open || layout.minimized) {
    return null;
  }

  const beginDrag = (e: React.PointerEvent<HTMLElement>, dir?: ResizeDir) => {
    if (layout.maximized || e.button !== 0 || !e.isPrimary || (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setDragging(true);

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = layout.x;
    const origY = layout.y;
    const origW = layout.w;
    const origH = layout.h;
    const desk = frame.current!.parentElement!;
    const maxDeskW = Math.max(minWidth, desk.clientWidth - 6);
    const maxDeskH = Math.max(minHeight, desk.clientHeight - 6);

    const handlePointerMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!dir) {
        onMove(Math.max(0, Math.min(maxDeskW - 120, origX + dx)), Math.max(0, Math.min(maxDeskH - 32, origY + dy)));
        return;
      }
      let nextX = origX;
      let nextY = origY;
      let nextW = origW;
      let nextH = origH;

      if (dir.includes('e')) {
        nextW = Math.min(maxDeskW - origX, Math.max(minWidth, origW + dx));
      }
      if (dir.includes('s')) {
        nextH = Math.min(maxDeskH - origY, Math.max(minHeight, origH + dy));
      }
      if (dir.includes('w')) {
        const rightEdge = origX + origW;
        const proposedX = Math.max(0, Math.min(rightEdge - minWidth, origX + dx));
        nextX = proposedX;
        nextW = rightEdge - proposedX;
      }
      if (dir.includes('n')) {
        const bottomEdge = origY + origH;
        const proposedY = Math.max(0, Math.min(bottomEdge - minHeight, origY + dy));
        nextY = proposedY;
        nextH = bottomEdge - proposedY;
      }
      onResize(Math.round(nextX), Math.round(nextY), Math.round(nextW), Math.round(nextH));
    };

    handle.addEventListener('pointermove', handlePointerMove);
    handle.addEventListener('lostpointercapture', () => {
      handle.removeEventListener('pointermove', handlePointerMove);
      setDragging(false);
    }, { once: true });
  };

  const style: React.CSSProperties = layout.maximized
    ? {
        left: 6,
        top: 6,
        width: 'calc(100% - 12px)',
        height: 'calc(100% - 12px)',
        zIndex: layout.zIndex,
      }
    : {
        left: layout.x,
        top: layout.y,
        width: layout.w,
        height: layout.h,
        zIndex: layout.zIndex,
      };

  return (
    <section
      ref={frame}
      data-window-id={id}
      data-motion={motion}
      data-dragging={dragging || undefined}
      className={`os-window ${active ? 'focused' : ''} ${urgent ? 'urgent' : ''}`}
      style={style}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (!focused) onFocus();
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <header
        className="os-window-titlebar"
        onPointerDown={(e) => beginDrag(e)}
        onDoubleClick={(e) => {
          if (!(e.target as HTMLElement).closest('button')) onToggleMaximize();
        }}
      >
        <div className="os-window-title">
          {icon}
          <span>{title}</span>
        </div>
        <div className="os-window-controls">
          <button
            type="button"
            data-sfx="none"
            className="win-ctrl-btn"
            title="最小化到任务栏"
            onClick={(e) => {
              e.stopPropagation();
              onMinimize();
            }}
          >
            _
          </button>
          <button
            type="button"
            data-sfx="none"
            className="win-ctrl-btn"
            title={layout.maximized ? '还原窗口大小' : '最大化'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleMaximize();
            }}
          >
            {layout.maximized ? '❐' : '□'}
          </button>
          <button
            type="button"
            data-sfx="none"
            className="win-ctrl-btn close-btn"
            title="关闭窗口（双击桌面图标重新打开）"
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
          >
            ×
          </button>
        </div>
      </header>

      <div
        className="os-window-body"
        onClickCapture={(e) => {
          if (!(e.target as HTMLElement).closest('.tab-btn:not(.active)') || prefersReducedMotion()) return;
          e.currentTarget.querySelector('.win-scroll-area')?.animate?.(
            [{ opacity: 0.6, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
            { duration: 170, easing: 'ease-out' },
          );
        }}
      >{children}</div>

      {/* 8 方向自由调整窗口大小热区 + 右下角经典拖拽手柄 */}
      {!layout.maximized &&
        RESIZE_DIRS.map((dir) => (
          <div
            key={dir}
            data-resize-handle={dir}
            className={`win-resize-handle dir-${dir}`}
            title="按住拖动调整窗口大小"
            onPointerDown={(e) => beginDrag(e, dir)}
          />
        ))}
    </section>
  );
};
