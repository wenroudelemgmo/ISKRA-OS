import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

// 复古 16x16 像素感加密工作站矢量图标（硬边缘 crispEdges，贴合 Win2000/老加密终端气质）
export const TerminalIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="1" y="2" width="14" height="12" fill="#182026" stroke="currentColor" strokeWidth="1" />
    <rect x="2" y="3" width="12" height="2" fill="currentColor" opacity="0.35" />
    <path d="M4 7L6 9L4 11" stroke="#4ade80" strokeWidth="1.5" />
    <rect x="8" y="10" width="4" height="1.5" fill="#4ade80" />
  </svg>
);

export const LedgerIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="2" y="1" width="12" height="14" fill="#1b1e23" stroke="currentColor" strokeWidth="1" />
    <rect x="4" y="4" width="8" height="1.5" fill="#f59e0b" />
    <rect x="4" y="7" width="5" height="1" fill="currentColor" />
    <rect x="10" y="7" width="2" height="1" fill="#4ade80" />
    <rect x="4" y="9.5" width="5" height="1" fill="currentColor" />
    <rect x="10" y="9.5" width="2" height="1" fill="#f87171" />
    <rect x="4" y="12" width="8" height="1" fill="currentColor" opacity="0.6" />
  </svg>
);

export const TaskBoardIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="2" y="2" width="12" height="13" fill="#1b1e23" stroke="currentColor" strokeWidth="1" />
    <rect x="5" y="1" width="6" height="2" fill="currentColor" />
    <rect x="4" y="5" width="2" height="2" fill="#4ade80" />
    <rect x="7" y="5.5" width="5" height="1" fill="currentColor" />
    <rect x="4" y="8.5" width="2" height="2" fill="#f59e0b" />
    <rect x="7" y="9" width="5" height="1" fill="currentColor" />
    <rect x="4" y="12" width="2" height="2" stroke="currentColor" strokeWidth="1" />
    <rect x="7" y="12.5" width="5" height="1" fill="currentColor" opacity="0.6" />
  </svg>
);

export const UrgentMailIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="1" y="3" width="14" height="10" fill="#231819" stroke="#f87171" strokeWidth="1" />
    <path d="M2 4L8 9L14 4" stroke="#f87171" strokeWidth="1.2" />
    <rect x="11" y="1" width="4" height="4" fill="#ef4444" />
    <rect x="12.5" y="1.8" width="1" height="2.2" fill="#fff" />
  </svg>
);

export const ResourceVaultIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="1" y="4" width="14" height="10" fill="#1b1e23" stroke="currentColor" strokeWidth="1" />
    <rect x="5" y="2" width="6" height="2" stroke="currentColor" strokeWidth="1" />
    <rect x="1" y="8" width="14" height="1" fill="currentColor" opacity="0.5" />
    <rect x="7" y="7" width="2" height="3" fill="#f59e0b" />
  </svg>
);

export const DossierIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <path d="M1 3H6L7.5 5H15V14H1V3Z" fill="#222018" stroke="#eab308" strokeWidth="1" />
    <rect x="3" y="7" width="10" height="1" fill="#eab308" opacity="0.7" />
    <rect x="3" y="9.5" width="7" height="1" fill="currentColor" opacity="0.7" />
    <rect x="3" y="11.5" width="5" height="1" fill="currentColor" opacity="0.5" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <path d="M5 7V5C5 3.3 6.3 2 8 2C9.7 2 11 3.3 11 5V7" stroke="currentColor" strokeWidth="1.5" />
    <rect x="3" y="7" width="10" height="7" fill="currentColor" opacity="0.2" stroke="currentColor" strokeWidth="1" />
    <rect x="7.2" y="9.5" width="1.6" height="2.5" fill="currentColor" />
  </svg>
);

export const SpeakerIcon: React.FC<IconProps & { muted?: boolean }> = ({ size = 14, muted = false, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <path d="M2 6H5L9 3V13L5 10H2V6Z" fill="currentColor" />
    {muted ? (
      <path d="M11 6L15 10M15 6L11 10" stroke="#f87171" strokeWidth="1.5" />
    ) : (
      <>
        <path d="M11 6C12 7 12 9 11 10" stroke="#4ade80" strokeWidth="1.2" />
        <path d="M13 4.5C14.5 6.5 14.5 9.5 13 11.5" stroke="#4ade80" strokeWidth="1.2" />
      </>
    )}
  </svg>
);

export const AlertSignalIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <path d="M8 2L15 14H1L8 2Z" fill="#451a1a" stroke="#f87171" strokeWidth="1.2" />
    <rect x="7.3" y="6" width="1.4" height="4" fill="#f87171" />
    <rect x="7.3" y="11.2" width="1.4" height="1.4" fill="#f87171" />
  </svg>
);

export const GeoMapIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="1" y="2" width="14" height="12" fill="#131c24" stroke="currentColor" strokeWidth="1" />
    <path d="M4 5L8 7L12 4M8 7L6 11L11 11" stroke="#60a5fa" strokeWidth="1.2" />
    <rect x="3" y="4" width="2" height="2" fill="#4ade80" />
    <rect x="7" y="6" width="2" height="2" fill="#f59e0b" />
    <rect x="11" y="3" width="2" height="2" fill="#f87171" />
    <rect x="5" y="10" width="2" height="2" fill="#4ade80" />
    <rect x="10" y="10" width="2" height="2" fill="#60a5fa" />
  </svg>
);

export const CadreRosterIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="2" y="2" width="12" height="12" fill="#1b1f25" stroke="currentColor" strokeWidth="1" />
    <rect x="5" y="4" width="3" height="3" fill="#fbbf24" />
    <rect x="4" y="8" width="5" height="4" fill="#4ade80" />
    <rect x="10" y="5" width="3" height="1" fill="currentColor" />
    <rect x="10" y="7.5" width="3" height="1" fill="currentColor" />
    <rect x="10" y="10" width="2" height="1" fill="currentColor" opacity="0.7" />
  </svg>
);

export const PressDeskIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <rect x="2" y="2" width="12" height="12" fill="#1e1915" stroke="#f59e0b" strokeWidth="1" />
    <rect x="4" y="4" width="8" height="2" fill="#f59e0b" />
    <rect x="4" y="7.5" width="4" height="4.5" fill="#78350f" stroke="#fbbf24" strokeWidth="0.8" />
    <rect x="9.5" y="7.5" width="3" height="1" fill="#e2e8f0" />
    <rect x="9.5" y="9.5" width="3" height="1" fill="#e2e8f0" />
    <rect x="9.5" y="11.5" width="2" height="1" fill="#94a3b8" />
  </svg>
);

export const NetsecIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} shapeRendering="crispEdges">
    <path d="M8 1.5L13.5 3.5V8.2C13.5 11.4 11 13.6 8 14.5C5 13.6 2.5 11.4 2.5 8.2V3.5L8 1.5Z" fill="#131c29" stroke="#60a5fa" strokeWidth="1.1" />
    <rect x="5" y="6" width="6" height="1.2" fill="#4ade80" />
    <rect x="6" y="8.5" width="4" height="1.2" fill="#4ade80" />
    <rect x="7" y="10.8" width="2" height="1.2" fill="#fbbf24" />
  </svg>
);
