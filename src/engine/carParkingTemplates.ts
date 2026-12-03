import type { GameFrameworkId, StudyItemType } from '../types/study';

export function buildCarParkingConfigJson(itemType: StudyItemType): string {
  return JSON.stringify(
    {
      template: 'car-parking-arcade',
      studyItemType: itemType,
      accentColor: '#38bdf8',
      bayGlowColor: '#34d399',
      trafficCount: 5,
      maxBays: 24,
      maxSpeed: 190,
      assistSpeed: 162,
      trackHeight: 960,
    },
    null,
    2
  );
}

export function buildCarParkingStylesCss(): string {
  return `/* Car Parking Arcade — Holographic StudyVerse Theme */
:root {
  color-scheme: dark;
  --cp-bg: #070d1b;
  --cp-glass: rgba(11, 23, 46, 0.72);
  --cp-glass-border: rgba(125, 211, 252, 0.34);
  --cp-accent: #38bdf8;
  --cp-emerald: #34d399;
}

.sv-park-shell {
  position: relative;
  isolation: isolate;
  width: 100%;
  height: 100%;
  min-height: 320px;
  overflow: hidden;
  border-radius: 0;
  background: radial-gradient(ellipse at 50% 32%, #173452 0%, #0d1d34 62%, #060b17 100%);
  color: #f4f9ff;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  user-select: none;
}

.sv-park-shell *,
.sv-park-shell *::before,
.sv-park-shell *::after {
  box-sizing: border-box;
}

.sv-park-shell button:disabled {
  opacity: 0.44;
  cursor: not-allowed;
}

.sv-park-viewport {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  touch-action: none;
  z-index: 1;
  background: radial-gradient(circle at 50% 15%, #244568 0%, #172d44 52%, #0c1828 100%);
  outline: none;
}

.sv-park-lot {
  position: absolute;
  top: 0;
  left: 0;
  isolation: isolate;
  transform-origin: 0 0;
  background: repeating-linear-gradient(90deg, #1d3147 0, #1d3147 72px, #192a3d 72px, #192a3d 145px);
  overflow: hidden;
  will-change: transform;
}

.sv-park-lot::before,
.sv-park-lot::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  z-index: 1;
  height: 12px;
  pointer-events: none;
  background: repeating-linear-gradient(90deg, #fbbf24 0 42px, #0f1f36 42px 84px);
}
.sv-park-lot::before { top: 0; }
.sv-park-lot::after { bottom: 0; }

.sv-park-bays {
  position: absolute;
  left: 55px;
  right: 55px;
  top: 70px;
  height: 199px;
  display: flex;
  z-index: 3;
}

.sv-park-bay {
  position: relative;
  height: 199px;
  min-width: 0;
  flex: 1 1 0%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  padding: 12px 6px 8px;
  background: rgba(13, 35, 58, 0.92);
  border: 3px solid #fde68a;
  border-top-width: 5px;
  border-bottom: 0;
  color: #f8fafc;
  cursor: pointer;
  overflow: hidden;
  transition: background-color 0.14s ease, box-shadow 0.14s ease;
}

.sv-park-bay:not(:first-child) {
  border-left: 0;
}

.sv-park-bay:not(:disabled):hover {
  background: rgba(24, 62, 92, 0.95);
}

.sv-park-bay.is-near {
  background: rgba(20, 74, 92, 0.94);
}

.sv-park-bay.is-selected {
  background: rgba(49, 46, 129, 0.92);
  box-shadow: inset 0 0 0 4px #38bdf8;
}

.sv-park-bay.is-ready {
  background: rgba(6, 95, 70, 0.94);
  box-shadow: inset 0 0 0 6px #34d399;
}

.sv-park-bay-badge {
  display: grid;
  place-items: center;
  min-width: 48px;
  height: 44px;
  padding: 0 9px;
  border-radius: 13px;
  background: linear-gradient(135deg, #4f46e5, #0284c7);
  border: 2px solid #bae6fd;
  font-size: 24px;
  font-weight: 900;
  line-height: 1;
  box-shadow: 0 6px 16px rgba(4, 16, 40, 0.6);
}

.sv-park-bay.is-ready .sv-park-bay-badge {
  background: linear-gradient(135deg, #059669, #10b981);
  border-color: #a7f3d0;
}

.sv-park-bay-caption {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.25;
  text-align: center;
  color: #e0f2fe;
  max-width: 100%;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7);
}

.sv-park-bay-tag {
  margin-top: auto;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
  background: rgba(56, 189, 248, 0.25);
  border: 1px solid rgba(125, 211, 252, 0.65);
  color: #e0f2fe;
}

.sv-park-divider {
  position: absolute;
  top: 270px;
  left: 0;
  right: 0;
  height: 10px;
  background: repeating-linear-gradient(90deg, #bae6fd 0 54px, transparent 54px 88px);
  opacity: 0.85;
}

.sv-park-lane {
  position: absolute;
  width: 100%;
  border-top: 5px dashed rgba(250, 204, 21, 0.55);
}
.sv-park-lane--1 { top: 382px; }
.sv-park-lane--2 { top: 477px; }
.sv-park-lane--3 { top: 572px; }
.sv-park-lane--4 { top: 667px; }
.sv-park-lane--5 { top: 762px; }

.sv-park-start {
  position: absolute;
  bottom: 34px;
  left: 50%;
  transform: translateX(-50%);
  width: 112px;
  height: 9px;
  background: repeating-linear-gradient(90deg, #f8fafc 0 14px, #0f172a 14px 28px);
  color: #e2e8f0;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.16em;
  text-align: center;
  line-height: 44px;
}

.sv-park-traffic {
  position: absolute;
  inset: 0;
  z-index: 7;
  pointer-events: none;
}

.sv-park-car,
.sv-park-npc {
  position: absolute;
  width: 50px;
  height: 82px;
  pointer-events: none;
  will-change: transform, left, top;
}

.sv-park-car {
  z-index: 8;
  filter: drop-shadow(0 9px 10px rgba(3, 10, 24, 0.85));
}

.sv-park-car-body {
  position: absolute;
  inset: 0;
  border: 3px solid #bae6fd;
  border-radius: 13px;
  background: linear-gradient(90deg, #0284c7 0%, #38bdf8 49%, #0369a1 100%);
  box-shadow: inset 0 0 0 2px #075985, 0 0 14px rgba(56, 189, 248, 0.45);
  display: flex;
  flex-direction: column;
  align-items: center;
}

.sv-park-car-hood {
  width: 70%;
  height: 15px;
  margin-top: 5px;
  border-top: 4px solid #fef08a;
  border-radius: 5px;
}

.sv-park-car-windshield {
  width: 38px;
  height: 18px;
  background: linear-gradient(45deg, #0f3a60, #a5f3fc);
  border: 2px solid #cffafe;
  border-radius: 5px;
}

.sv-park-car-roof {
  width: 21px;
  height: 21px;
  margin: auto;
  border-radius: 50%;
  background: #0c4a6e;
  color: #fef08a;
  font-size: 11px;
  font-weight: 900;
  display: grid;
  place-items: center;
}

.sv-park-car-rear {
  width: 36px;
  height: 8px;
  margin-bottom: 6px;
  border-radius: 4px;
  background: #7dd3fc;
}

.sv-park-wheel {
  position: absolute;
  width: 11px;
  height: 21px;
  background: #090d16;
  border: 2px solid #020617;
  border-radius: 5px;
  z-index: -1;
}
.sv-park-wheel-tl { top: 12px; left: -7px; }
.sv-park-wheel-tr { top: 12px; right: -7px; }
.sv-park-wheel-bl { bottom: 12px; left: -7px; }
.sv-park-wheel-br { bottom: 12px; right: -7px; }

.sv-park-car.is-parked .sv-park-car-body {
  border-color: #6ee7b7;
  box-shadow: 0 0 0 4px rgba(52, 211, 153, 0.42);
}

.sv-park-npc {
  filter: drop-shadow(0 7px 7px rgba(2, 10, 24, 0.65));
}

.sv-park-npc-body {
  position: absolute;
  inset: 0;
  border: 3px solid var(--npc-rim, #fde68a);
  border-radius: 12px;
  background: linear-gradient(90deg, var(--npc-dark, #b45309), var(--npc-light, #fbbf24) 48%, var(--npc-dark, #b45309));
  box-shadow: inset 0 0 0 2px rgba(2, 17, 36, 0.24);
}
.sv-park-npc-body::before {
  content: "";
  position: absolute;
  top: 12px;
  left: 5px;
  right: 5px;
  height: 15px;
  border: 2px solid rgba(238, 253, 255, 0.72);
  border-radius: 5px;
  background: linear-gradient(135deg, #285172, #92d1e6);
}
.sv-park-npc-body::after {
  content: "";
  position: absolute;
  left: 9px;
  right: 9px;
  bottom: 11px;
  height: 23px;
  border: 2px solid rgba(234, 246, 255, 0.5);
  border-radius: 6px;
  background: rgba(12, 35, 64, 0.34);
}
.sv-park-npc::before,
.sv-park-npc::after {
  content: "";
  position: absolute;
  z-index: -1;
  left: -7px;
  right: -7px;
  height: 17px;
  border-left: 10px solid #0b1525;
  border-right: 10px solid #0b1525;
}
.sv-park-npc::before { top: 12px; }
.sv-park-npc::after { bottom: 12px; }
.sv-park-npc--1 { --npc-rim: #fde68a; --npc-light: #fbbf24; --npc-dark: #b45309; }
.sv-park-npc--2 { --npc-rim: #fbcfe8; --npc-light: #f472b6; --npc-dark: #9d174d; }
.sv-park-npc--3 { --npc-rim: #99f6e4; --npc-light: #2dd4bf; --npc-dark: #0f766e; }
.sv-park-npc--4 { --npc-rim: #ddd6fe; --npc-light: #a78bfa; --npc-dark: #5b21b6; }
.sv-park-npc--5 { --npc-rim: #d9f99d; --npc-light: #a3e635; --npc-dark: #4d7c0f; }

/* Holographic HUD */
.sv-park-hud {
  position: absolute;
  z-index: 15;
  inset: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 12px;
  background: linear-gradient(180deg, rgba(6, 13, 29, 0.92), rgba(9, 19, 41, 0.72));
  border-bottom: 1px solid rgba(125, 211, 252, 0.25);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.sv-park-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sv-park-mark {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, #6366f1, #22d3ee);
  color: #fff;
  font-weight: 900;
  font-size: 16px;
  box-shadow: 0 0 12px rgba(56, 189, 248, 0.45);
}

.sv-park-brand-text {
  min-width: 0;
}

.sv-park-title {
  margin: 0;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.06em;
  color: #f8fafc;
  white-space: nowrap;
}

.sv-park-sub {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #7dd3fc;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sv-park-instruments {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.sv-park-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2px 8px;
  border-radius: 8px;
  border: 1px solid rgba(125, 211, 252, 0.24);
  background: rgba(15, 28, 56, 0.58);
}

.sv-park-stat span {
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #93c5fd;
}

.sv-park-stat strong {
  font-size: 12px;
  font-weight: 800;
  color: #f8fafc;
}

.sv-park-stat--state strong {
  color: #6ee7b7;
}

.sv-park-info-btn {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 10px;
  border: 1px solid rgba(186, 230, 253, 0.52);
  background: rgba(30, 58, 138, 0.45);
  color: #f8fafc;
  font-family: Georgia, serif;
  font-style: italic;
  font-weight: 900;
  font-size: 17px;
  cursor: pointer;
  display: grid;
  place-items: center;
}
.sv-park-info-btn:hover {
  background: rgba(56, 189, 248, 0.38);
  border-color: #ffffff;
}

/* Prompt Banner + Interactive Answer Bar */
.sv-park-prompt-bar {
  position: absolute;
  z-index: 14;
  top: 52px;
  left: 10px;
  right: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 11px;
  border-radius: 12px;
  border: 1px solid rgba(125, 211, 252, 0.34);
  background: rgba(9, 20, 42, 0.8);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.sv-park-prompt-text {
  font-size: 12px;
  font-weight: 700;
  color: #e0f2fe;
  flex: 1 1 180px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sv-park-inline-inputs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.sv-park-input {
  padding: 4px 9px;
  border-radius: 8px;
  border: 1px solid rgba(125, 211, 252, 0.45);
  background: rgba(6, 13, 29, 0.9);
  color: #f8fafc;
  font-size: 12px;
  min-width: 120px;
}

.sv-park-action-chip {
  padding: 4px 10px;
  border-radius: 8px;
  border: 1px solid rgba(110, 231, 183, 0.6);
  background: rgba(5, 150, 105, 0.35);
  color: #d1fae5;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}
.sv-park-action-chip:hover:not(:disabled) {
  background: rgba(16, 185, 129, 0.55);
}

/* Status Toast */
.sv-park-toast {
  position: absolute;
  z-index: 14;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  max-width: min(440px, calc(100% - 240px));
  padding: 5px 11px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.36);
  background: rgba(8, 19, 39, 0.84);
  color: #e0f2fe;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  pointer-events: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sv-park-toast.is-error {
  border-color: rgba(251, 191, 36, 0.72);
  color: #fef3c7;
}
.sv-park-toast.is-success {
  border-color: rgba(52, 211, 153, 0.75);
  color: #d1fae5;
}

/* Controls Overlay */
.sv-park-controls {
  position: absolute;
  z-index: 16;
  inset: auto 0 8px;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  padding: 0 12px;
  pointer-events: none;
}

.sv-park-dpad {
  --cp-arrow: clamp(32px, 7.5vh, 44px);
  display: grid;
  grid-template-columns: repeat(3, var(--cp-arrow));
  grid-template-rows: repeat(3, var(--cp-arrow));
  grid-template-areas: ". up ." "left brake right" ". down .";
  gap: 4px;
  pointer-events: auto;
}

.sv-park-dir {
  width: var(--cp-arrow);
  height: var(--cp-arrow);
  padding: 0;
  border-radius: 11px;
  border: 1px solid rgba(186, 230, 253, 0.45);
  background: rgba(15, 34, 66, 0.56);
  color: #f8fafc;
  font-size: 16px;
  font-weight: 800;
  display: grid;
  place-items: center;
  touch-action: none;
  cursor: pointer;
  backdrop-filter: blur(6px);
}
.sv-park-dir.up { grid-area: up; }
.sv-park-dir.left { grid-area: left; }
.sv-park-dir.brake { grid-area: brake; background: rgba(127, 29, 58, 0.55); font-size: 12px; }
.sv-park-dir.right { grid-area: right; }
.sv-park-dir.down { grid-area: down; }
.sv-park-dir:not(:disabled):hover,
.sv-park-dir.is-held {
  background: rgba(79, 70, 229, 0.78);
  border-color: #ffffff;
}

.sv-park-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  pointer-events: auto;
}

.sv-park-submit-btn {
  min-width: 96px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid rgba(167, 243, 208, 0.8);
  background: linear-gradient(135deg, rgba(16, 185, 129, 0.85), rgba(5, 150, 105, 0.9));
  color: #ffffff;
  font-size: 12px;
  font-weight: 900;
  letter-spacing: 0.06em;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(4, 120, 87, 0.45);
}
.sv-park-submit-btn:not(:disabled):hover {
  filter: brightness(1.12);
}

.sv-park-reset-btn {
  min-width: 96px;
  padding: 6px 10px;
  border-radius: 10px;
  border: 1px solid rgba(186, 230, 253, 0.45);
  background: rgba(15, 34, 66, 0.62);
  color: #e0f2fe;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
}

/* Modal Dialog */
.sv-park-modal-backdrop {
  position: absolute;
  inset: 0;
  z-index: 25;
  display: grid;
  place-items: center;
  padding: 12px;
  background: rgba(4, 10, 24, 0.8);
  backdrop-filter: blur(8px);
}

.sv-park-modal {
  width: min(520px, 100%);
  max-height: calc(100% - 8px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  border: 1px solid rgba(125, 211, 252, 0.48);
  background: linear-gradient(155deg, #162a4f, #0b1730 75%);
  color: #f8fafc;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.72);
}

.sv-park-modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.14);
}
.sv-park-modal-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 800;
}

.sv-park-modal-close {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.08);
  color: #ffffff;
  font-size: 18px;
  cursor: pointer;
}

.sv-park-modal-body {
  padding: 14px 16px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
}

.sv-park-modal-q {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.45;
  color: #ffffff;
}

.sv-park-modal-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 7px;
}

.sv-park-modal-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 10px;
  border: 1px solid rgba(125, 211, 252, 0.3);
  background: rgba(15, 34, 66, 0.8);
  color: #f8fafc;
  text-align: left;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.sv-park-modal-item:hover {
  border-color: #38bdf8;
  background: rgba(30, 58, 138, 0.72);
}

.sv-park-modal-num {
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 7px;
  background: #4f46e5;
  color: #ffffff;
  font-weight: 800;
  display: grid;
  place-items: center;
  font-size: 12px;
}

.sv-park-modal-foot {
  padding: 10px 16px 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}

.sv-park-modal-resume {
  width: 100%;
  padding: 9px 14px;
  border-radius: 10px;
  border: 0;
  background: #e0f2fe;
  color: #082f49;
  font-weight: 800;
  font-size: 13px;
  cursor: pointer;
}

.is-hidden {
  display: none !important;
}

@media (max-width: 520px) {
  .sv-park-stat--state { display: none; }
  .sv-park-toast { display: none; }
  .sv-park-dpad { --cp-arrow: 34px; }
  .sv-park-submit-btn, .sv-park-reset-btn { min-width: 82px; font-size: 11px; }
}
`;
}

export function buildCarParkingHelpersJs(itemType: StudyItemType): string {
  return `import config from './config.json';

export const TRACK_HEIGHT = config.trackHeight || 960;
const ROAD_BANDS = [335, 430, 525, 620, 715];
const SIDE_MARGIN = 67;

export function getTheme() {
  return {
    accent: config.accentColor || '#38bdf8',
    bayGlow: config.bayGlowColor || '#34d399',
    maxSpeed: config.maxSpeed || 190,
    assistSpeed: config.assistSpeed || 162,
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function approach(v, amt) {
  return v > 0 ? Math.max(0, v - amt) : Math.min(0, v + amt);
}

export function buildTrack(numberOfBays) {
  const count = Math.max(2, Math.min(24, numberOfBays || 2));
  const width = Math.max(960, 110 + count * 186);
  const slotWidth = (width - 110) / count;
  const bays = Array.from({ length: count }, (_, index) => ({
    index,
    x: 55 + index * slotWidth,
    centerX: 55 + (index + 0.5) * slotWidth,
    width: slotWidth,
    minY: 70,
    maxY: 269,
  }));
  return { width, height: TRACK_HEIGHT, bays };
}

export function startingCar(track) {
  return { x: track.width / 2, y: track.height - 83, heading: 0, speed: 0 };
}

export function shortestAngle(a, b) {
  return ((a - b + 540) % 360) - 180;
}

export function stepDriving(car, inputs, seconds, track) {
  const dt = clamp(Number.isFinite(seconds) ? seconds : 0, 0, 0.05);
  const maxSpeed = getTheme().maxSpeed;
  const forward = Boolean(inputs.forward);
  const reverse = Boolean(inputs.reverse);
  const brake = Boolean(inputs.brake);
  let speed = car.speed;
  if (brake || (forward && reverse)) speed = approach(speed, 480 * dt);
  else if (forward) speed = clamp(speed + 205 * dt, -115, maxSpeed);
  else if (reverse) speed = clamp(speed - 155 * dt, -115, maxSpeed);
  else speed = approach(speed, 95 * dt);

  let heading = car.heading;
  const steer = (inputs.right ? 1 : 0) - (inputs.left ? 1 : 0);
  if (Math.abs(speed) > 3) heading += ((steer * speed) / maxSpeed) * 98 * dt;
  heading = shortestAngle(heading, 0);

  const angle = (heading * Math.PI) / 180;
  const x = car.x + Math.sin(angle) * speed * dt;
  const y = car.y - Math.cos(angle) * speed * dt;
  const boundedX = clamp(x, 32, track.width - 32);
  const boundedY = clamp(y, 54, track.height - 37);
  if (x !== boundedX || y !== boundedY) speed = 0;
  return { x: boundedX, y: boundedY, heading, speed };
}

export function parkingStatus(car, track) {
  const bay = track.bays.find(
    (row) => car.x >= row.x && car.x <= row.x + row.width && car.y >= row.minY && car.y <= row.maxY
  );
  if (!bay) {
    return { index: -1, ready: false, reason: 'Drive through traffic into a numbered bay to park.' };
  }
  const angle = (Number.isFinite(car.heading) ? car.heading : 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle));
  const sin = Math.abs(Math.sin(angle));
  const halfWidth = 25 * cos + 41 * sin;
  const halfHeight = 25 * sin + 41 * cos;
  const inset = 5;
  const inside =
    car.x - halfWidth >= bay.x + inset &&
    car.x + halfWidth <= bay.x + bay.width - inset &&
    car.y - halfHeight >= bay.minY + inset &&
    car.y + halfHeight <= bay.maxY - inset;
  return {
    index: bay.index,
    ready: inside,
    reason: inside
      ? 'Parked inside Bay ' + (bay.index + 1) + '. Press PARK to confirm.'
      : 'Bay ' + (bay.index + 1) + ': align inside painted lines.',
  };
}

export function assistedRoute(car, track, bayIndex) {
  const bay = track.bays.find((c) => c.index === bayIndex);
  if (!bay) return [];
  const approachY = Math.max(342, Math.min(car.y, track.height - 145));
  return [
    { x: car.x, y: approachY },
    { x: bay.centerX, y: approachY },
    { x: bay.centerX, y: 192 },
  ];
}

export function driveAssisted(car, waypoints, seconds) {
  const dt = clamp(Number.isFinite(seconds) ? seconds : 0, 0, 0.05);
  const next = waypoints.slice();
  const state = { ...car };
  let remaining = getTheme().assistSpeed * dt;
  while (next.length && remaining > 0) {
    const point = next[0];
    const dx = point.x - state.x;
    const dy = point.y - state.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) {
      next.shift();
      continue;
    }
    const step = Math.min(dist, remaining);
    state.x += (dx / dist) * step;
    state.y += (dy / dist) * step;
    state.heading = (Math.atan2(dx, -dy) * 180) / Math.PI;
    state.speed = dt > 0 ? step / dt : 0;
    remaining -= step;
    if (step >= dist - 0.01) next.shift();
  }
  if (!next.length) {
    state.heading = 0;
    state.speed = 0;
  }
  return { car: state, waypoints: next };
}

export function createTraffic(track) {
  const offsets = [0.18, 0.49, 0.82, 0.32, 0.67];
  const bands = ROAD_BANDS.slice(0, config.trafficCount || 5);
  return bands.map((laneY, id) => ({
    id,
    laneY,
    x: clamp(track.width * offsets[id % offsets.length], SIDE_MARGIN, track.width - SIDE_MARGIN),
    y: laneY,
    targetY: laneY,
    direction: id % 2 === 0 ? 1 : -1,
    speed: 58 + (id * 13) % 45,
    turnIn: 1.8 + id * 0.4,
  }));
}

export function stepTraffic(cars, seconds, track) {
  const dt = clamp(Number.isFinite(seconds) ? seconds : 0, 0, 0.05);
  if (dt === 0) return cars;
  return cars.map((car) => {
    let x = car.x;
    let y = car.y;
    let direction = car.direction;
    let speed = car.speed;
    let targetY = car.targetY;
    let turnIn = car.turnIn - dt;
    if (turnIn <= 0) {
      if (Math.random() < 0.23) direction = -direction;
      speed = 50 + Math.random() * 52;
      targetY = car.laneY + (Math.random() * 16 - 8);
      turnIn = 1.4 + Math.random() * 2.2;
    }
    x += direction * speed * dt;
    const right = track.width - SIDE_MARGIN;
    if (x < SIDE_MARGIN) {
      x = SIDE_MARGIN + (SIDE_MARGIN - x);
      direction = 1;
    }
    if (x > right) {
      x = right - (x - right);
      direction = -1;
    }
    y = clamp(y + clamp(targetY - y, -18 * dt, 18 * dt), car.laneY - 8, car.laneY + 8);
    return { ...car, x, y, direction, speed, targetY, turnIn };
  });
}

export function hitTraffic(player, cars) {
  if (!player) return false;
  const angle = (player.heading * Math.PI) / 180;
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  const halfWidth = 25 * c + 41 * s;
  const halfHeight = 25 * s + 41 * c;
  return cars.some(
    (npc) => Math.abs(player.x - npc.x) < halfWidth + 37 && Math.abs(player.y - npc.y) < halfHeight + 21
  );
}

export function buildParkingModel(rawItem) {
  const item = rawItem || {};
  const type = item.item_type || '${itemType}';
  const c = item.content || {};

  if (type === 'multiple_choice' || type === 'multiple_select') {
    const rawOpts = Array.isArray(c.options) && c.options.length >= 2
      ? c.options
      : [{ id: 'a', text: 'Option 1' }, { id: 'b', text: 'Option 2' }];
    return {
      itemType: type,
      modeLabel: type === 'multiple_select' ? 'MULTI SELECT' : 'MULTIPLE CHOICE',
      heading: c.question || 'Drive to the matching parking bay',
      actionMode: type === 'multiple_select' ? 'multi' : 'single',
      bays: rawOpts.slice(0, 24).map((o, i) => ({ id: o.id, label: o.text, badge: String(i + 1) })),
      steps: [],
      blanks: [],
      backText: '',
      unit: '',
    };
  }

  if (type === 'flashcard') {
    return {
      itemType: type,
      modeLabel: 'FLASHCARD',
      heading: c.front || 'Flashcard Challenge',
      actionMode: 'flashcard',
      bays: [
        { id: '__flip__', label: 'Flip Card', badge: '1' },
        { id: '__done__', label: 'Mark Reviewed', badge: '2' },
      ],
      steps: [],
      blanks: [],
      backText: c.back || 'Reviewed!',
      unit: '',
    };
  }

  if (type === 'math_numeric') {
    return {
      itemType: type,
      modeLabel: 'MATH NUMERIC',
      heading: c.prompt || 'Enter numeric answer and park in Bay 1',
      actionMode: 'input_numeric',
      bays: [
        { id: '__submit__', label: 'Submit Answer', badge: '1' },
        { id: '__clear__', label: 'Clear Input', badge: '2' },
      ],
      steps: [],
      blanks: [{ id: 'main', placeholder: c.unit ? 'Value (' + c.unit + ')' : 'Numeric value...' }],
      backText: '',
      unit: c.unit || '',
    };
  }

  if (type === 'fill_blank') {
    const blanks = Array.isArray(c.blanks) && c.blanks.length > 0
      ? c.blanks
      : [{ id: 'blank_1', placeholder: 'Type answer...' }];
    return {
      itemType: type,
      modeLabel: 'FILL BLANK',
      heading: c.prompt || 'Fill the blank and park in Bay 1',
      actionMode: 'input_blanks',
      bays: [
        { id: '__submit__', label: 'Submit Blanks', badge: '1' },
        { id: '__info__', label: 'Open Question', badge: '2' },
      ],
      steps: [],
      blanks,
      backText: '',
      unit: '',
    };
  }

  if (type === 'ordering') {
    const choices = Array.isArray(c.choices) && c.choices.length >= 2
      ? c.choices
      : [{ id: 's1', label: 'Step 1' }, { id: 's2', label: 'Step 2' }];
    return {
      itemType: type,
      modeLabel: 'ORDERING',
      heading: c.prompt || 'Park in bays sequentially in order',
      actionMode: 'order',
      bays: choices.slice(0, 24).map((ch, i) => ({ id: ch.id, label: ch.label, badge: String(i + 1) })),
      steps: [],
      blanks: [],
      backText: '',
      unit: '',
    };
  }

  if (type === 'connect_dots') {
    const pts = Array.isArray(c.points) && c.points.length >= 2
      ? c.points
      : [{ id: 'A', x: 10, y: 20 }, { id: 'B', x: 40, y: 50 }];
    const ySteps = pts
      .slice()
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((p, i) => ({ id: 'y_' + i, numVal: p.y, label: 'Y = ' + p.y }));
    const xBays = pts
      .slice()
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map((p, i) => ({ id: String(p.x), numVal: p.x, label: 'X = ' + p.x, badge: String(i + 1) }));
    return {
      itemType: type,
      modeLabel: 'COORDINATES',
      heading: c.instructions || 'Park in each matching X bay for Y',
      actionMode: 'pair_coords',
      bays: xBays,
      steps: ySteps,
      blanks: [],
      backText: '',
      unit: '',
    };
  }

  const leftList = Array.isArray(c.left) && c.left.length >= 2
    ? c.left
    : [{ id: 'l1', label: 'Item A' }, { id: 'l2', label: 'Item B' }];
  const rightList = Array.isArray(c.right) && c.right.length >= 2
    ? c.right
    : [{ id: 'r1', label: 'Match A' }, { id: 'r2', label: 'Match B' }];
  return {
    itemType: type,
    modeLabel: 'MATCHING',
    heading: 'Drive into each matching bay',
    actionMode: 'pair_left',
    bays: rightList.slice(0, 24).map((r, i) => ({ id: r.id, label: r.label, badge: String(i + 1) })),
    steps: leftList.map((l) => ({ id: l.id, label: l.label })),
    blanks: [],
    backText: '',
    unit: '',
  };
}
`;
}

function buildVanillaEntry(itemType: StudyItemType): string {
  return `import './styles.css';
import {
  TRACK_HEIGHT,
  assistedRoute,
  buildParkingModel,
  buildTrack,
  createTraffic,
  driveAssisted,
  hitTraffic,
  parkingStatus,
  startingCar,
  stepDriving,
  stepTraffic,
} from './helpers.js';

// Web Framework: Vanilla JS (HTML / DOM)
// Supported Study Item Type: ${itemType}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const model = buildParkingModel(item);
  const track = buildTrack(model.bays.length);
  let vehicle = startingCar(track);
  let movingCars = createTraffic(track);
  let waypoints = [];
  let assistedIndex = -1;
  let paused = false;
  let submitted = false;
  let flipped = false;
  let stepIdx = 0;
  let pairsMap = {};
  let coordPairs = [];
  let selectedIds = [];
  let orderedIds = [];
  let inputValues = model.blanks.map(() => '');
  let rafId = 0;
  let prevTime = 0;
  let collisionTimer = 0;

  const heldKeys = new Set();
  const pointerCmds = new Map();
  const cmdState = { forward: false, reverse: false, left: false, right: false, brake: false };
  const keyMap = {
    arrowup: 'forward', w: 'forward',
    arrowdown: 'reverse', s: 'reverse',
    arrowleft: 'left', a: 'left',
    arrowright: 'right', d: 'right',
    ' ': 'brake', b: 'brake',
  };

  container.innerHTML = '';
  const shell = document.createElement('main');
  shell.className = 'sv-park-shell';
  shell.innerHTML = \`
    <div class="sv-park-viewport" tabindex="0" aria-label="Car Parking Arcade Stage">
      <div class="sv-park-lot">
        <div class="sv-park-bays"></div>
        <div class="sv-park-divider"></div>
        <div class="sv-park-lane sv-park-lane--1"></div>
        <div class="sv-park-lane sv-park-lane--2"></div>
        <div class="sv-park-lane sv-park-lane--3"></div>
        <div class="sv-park-lane sv-park-lane--4"></div>
        <div class="sv-park-lane sv-park-lane--5"></div>
        <div class="sv-park-start">START</div>
        <div class="sv-park-traffic"></div>
        <div class="sv-park-car">
          <span class="sv-park-wheel sv-park-wheel-tl"></span>
          <span class="sv-park-wheel sv-park-wheel-tr"></span>
          <span class="sv-park-wheel sv-park-wheel-bl"></span>
          <span class="sv-park-wheel sv-park-wheel-br"></span>
          <span class="sv-park-car-body">
            <span class="sv-park-car-hood"></span>
            <span class="sv-park-car-windshield"></span>
            <span class="sv-park-car-roof">★</span>
            <span class="sv-park-car-rear"></span>
          </span>
        </div>
      </div>
    </div>

    <header class="sv-park-hud">
      <div class="sv-park-brand">
        <span class="sv-park-mark">P</span>
        <div class="sv-park-brand-text">
          <h1 class="sv-park-title">CAR PARKING</h1>
          <div class="sv-park-sub" data-role="mode-label"></div>
        </div>
      </div>
      <div class="sv-park-instruments">
        <div class="sv-park-stat"><span>GEAR</span><strong data-role="gear">N</strong></div>
        <div class="sv-park-stat"><span>SPD</span><strong data-role="speed">0</strong></div>
        <div class="sv-park-stat sv-park-stat--state"><span>STATE</span><strong data-role="state">READY</strong></div>
      </div>
      <button type="button" class="sv-park-info-btn" data-role="info" aria-label="Question details" title="Question & choices (I)">i</button>
    </header>

    <div class="sv-park-prompt-bar">
      <div class="sv-park-prompt-text" data-role="prompt-text"></div>
      <div class="sv-park-inline-inputs" data-role="inline-inputs"></div>
    </div>

    <div class="sv-park-toast" data-role="toast">Drive around traffic into a bay and press PARK.</div>

    <div class="sv-park-controls">
      <div class="sv-park-dpad">
        <button type="button" class="sv-park-dir up" data-cmd="forward" aria-label="Forward">↑</button>
        <button type="button" class="sv-park-dir left" data-cmd="left" aria-label="Steer Left">←</button>
        <button type="button" class="sv-park-dir brake" data-cmd="brake" aria-label="Brake">■</button>
        <button type="button" class="sv-park-dir right" data-cmd="right" aria-label="Steer Right">→</button>
        <button type="button" class="sv-park-dir down" data-cmd="reverse" aria-label="Reverse">↓</button>
      </div>
      <div class="sv-park-actions">
        <button type="button" class="sv-park-submit-btn" data-role="park" disabled>P PARK</button>
        <button type="button" class="sv-park-reset-btn" data-role="reset">↺ Reset</button>
      </div>
    </div>

    <div class="sv-park-modal-backdrop is-hidden" data-role="modal">
      <section class="sv-park-modal" role="dialog" aria-modal="true">
        <header class="sv-park-modal-head">
          <h2 data-role="modal-title">Question &amp; Parking Bays</h2>
          <button type="button" class="sv-park-modal-close" data-role="modal-close" aria-label="Close">×</button>
        </header>
        <div class="sv-park-modal-body">
          <p class="sv-park-modal-q" data-role="modal-q"></p>
          <ul class="sv-park-modal-list" data-role="modal-list"></ul>
          <p style="margin:0;font-size:12px;color:#93c5fd;">
            Arrow keys / WASD steer, Space brakes, P parks, R resets. Click any bay or option for assisted driving.
          </p>
        </div>
        <div class="sv-park-modal-foot">
          <button type="button" class="sv-park-modal-resume" data-role="modal-resume">Back to Driving</button>
        </div>
      </section>
    </div>
  \`;
  container.appendChild(shell);

  const viewport = shell.querySelector('.sv-park-viewport');
  const lotEl = shell.querySelector('.sv-park-lot');
  const baysEl = shell.querySelector('.sv-park-bays');
  const trafficEl = shell.querySelector('.sv-park-traffic');
  const carEl = shell.querySelector('.sv-park-car');
  const gearEl = shell.querySelector('[data-role="gear"]');
  const speedEl = shell.querySelector('[data-role="speed"]');
  const stateEl = shell.querySelector('[data-role="state"]');
  const modeLabelEl = shell.querySelector('[data-role="mode-label"]');
  const promptEl = shell.querySelector('[data-role="prompt-text"]');
  const inlineInputsEl = shell.querySelector('[data-role="inline-inputs"]');
  const toastEl = shell.querySelector('[data-role="toast"]');
  const parkBtn = shell.querySelector('[data-role="park"]');
  const resetBtn = shell.querySelector('[data-role="reset"]');
  const infoBtn = shell.querySelector('[data-role="info"]');
  const modalBackdrop = shell.querySelector('[data-role="modal"]');
  const modalCloseBtn = shell.querySelector('[data-role="modal-close"]');
  const modalResumeBtn = shell.querySelector('[data-role="modal-resume"]');
  const modalQEl = shell.querySelector('[data-role="modal-q"]');
  const modalListEl = shell.querySelector('[data-role="modal-list"]');

  lotEl.style.width = track.width + 'px';
  lotEl.style.height = track.height + 'px';
  modeLabelEl.textContent = model.modeLabel;

  const bayButtons = model.bays.map((bay, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sv-park-bay';
    btn.innerHTML = '<span class="sv-park-bay-badge"></span><span class="sv-park-bay-caption"></span><span class="sv-park-bay-tag is-hidden"></span>';
    btn.querySelector('.sv-park-bay-badge').textContent = bay.badge;
    btn.querySelector('.sv-park-bay-caption').textContent = bay.label;
    btn.addEventListener('click', () => assistTo(idx));
    return btn;
  });
  baysEl.replaceChildren(...bayButtons);

  const npcNodes = movingCars.map((_npc, idx) => {
    const node = document.createElement('div');
    node.className = 'sv-park-npc sv-park-npc--' + ((idx % 5) + 1);
    node.innerHTML = '<span class="sv-park-npc-body"></span>';
    return node;
  });
  trafficEl.replaceChildren(...npcNodes);

  function setToast(msg, kind) {
    toastEl.textContent = msg;
    toastEl.classList.toggle('is-error', kind === 'error');
    toastEl.classList.toggle('is-success', kind === 'success');
  }

  function updatePromptAndInlineUi() {
    if (model.actionMode === 'flashcard') {
      promptEl.textContent = flipped ? 'BACK: ' + model.backText : 'FRONT: ' + model.heading;
    } else if (model.actionMode === 'pair_left' || model.actionMode === 'pair_coords') {
      const activeStep = model.steps[stepIdx];
      promptEl.textContent = activeStep
        ? 'Step ' + (stepIdx + 1) + '/' + model.steps.length + ': ' + activeStep.label + ' -> park in match bay'
        : model.heading;
    } else if (model.actionMode === 'order') {
      promptEl.textContent =
        orderedIds.length > 0
          ? 'Sequence (' + orderedIds.length + '/' + model.bays.length + '): ' +
            orderedIds.map((id) => {
              const b = model.bays.find((x) => x.id === id);
              return b ? '#' + b.badge : id;
            }).join(' -> ')
          : model.heading;
    } else if (model.actionMode === 'multi') {
      promptEl.textContent = model.heading + ' (' + selectedIds.length + ' tagged)';
    } else {
      promptEl.textContent = model.heading;
    }

    inlineInputsEl.innerHTML = '';
    if (model.actionMode === 'input_numeric' || model.actionMode === 'input_blanks') {
      model.blanks.forEach((b, i) => {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'sv-park-input';
        inp.placeholder = b.placeholder || 'Type answer...';
        inp.value = inputValues[i] || '';
        inp.addEventListener('input', (e) => {
          inputValues[i] = e.target.value;
        });
        inlineInputsEl.appendChild(inp);
      });
    } else if (model.actionMode === 'multi' && selectedIds.length > 0) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'sv-park-action-chip';
      go.textContent = 'Submit (' + selectedIds.length + ')';
      go.addEventListener('click', () => {
        if (submitted) return;
        submitted = true;
        submit({ kind: 'multiple_select', choiceIds: selectedIds.slice() });
      });
      inlineInputsEl.appendChild(go);
    } else if (model.actionMode === 'order' && orderedIds.length > 0) {
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'sv-park-action-chip';
      undo.textContent = 'Undo';
      undo.addEventListener('click', () => {
        orderedIds.pop();
        updatePromptAndInlineUi();
        renderWorld();
      });
      inlineInputsEl.appendChild(undo);
    }
  }

  function renderModal() {
    modalQEl.textContent = model.actionMode === 'flashcard' && flipped
      ? model.heading + ' — Back: ' + model.backText
      : model.heading;
    const rows = model.bays.map((b, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-park-modal-item';
      const num = document.createElement('span');
      num.className = 'sv-park-modal-num';
      num.textContent = b.badge;
      const txt = document.createElement('span');
      txt.textContent = b.label;
      btn.append(num, txt);
      btn.addEventListener('click', () => {
        closeModal();
        assistTo(idx);
      });
      li.appendChild(btn);
      return li;
    });
    modalListEl.replaceChildren(...rows);
  }

  function positionCamera() {
    if (!viewport || !track || !vehicle) return;
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    if (!w || !h) return;
    const scale = Math.max(w / track.width, h / TRACK_HEIGHT);
    const ww = track.width * scale;
    const wh = TRACK_HEIGHT * scale;
    const ox = ww <= w ? (w - ww) / 2 : clamp(w / 2 - vehicle.x * scale, w - ww, 0);
    const oy = wh <= h ? (h - wh) / 2 : clamp(h / 2 - vehicle.y * scale, h - wh, 0);
    lotEl.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0) scale(' + scale.toFixed(4) + ')';
  }

  function renderWorld() {
    carEl.style.left = (vehicle.x / track.width) * 100 + '%';
    carEl.style.top = (vehicle.y / TRACK_HEIGHT) * 100 + '%';
    carEl.style.transform = 'translate(-50%,-50%) rotate(' + vehicle.heading.toFixed(1) + 'deg)';
    carEl.classList.toggle('is-parked', submitted);

    movingCars.forEach((npc, idx) => {
      const node = npcNodes[idx];
      if (!node) return;
      node.style.left = (npc.x / track.width) * 100 + '%';
      node.style.top = (npc.y / TRACK_HEIGHT) * 100 + '%';
      node.style.transform = 'translate(-50%,-50%) rotate(' + (npc.direction > 0 ? 90 : -90) + 'deg)';
    });

    positionCamera();

    const p = parkingStatus(vehicle, track);
    bayButtons.forEach((btn, idx) => {
      const bay = model.bays[idx];
      const tag = btn.querySelector('.sv-park-bay-tag');
      let tagText = '';
      if (model.actionMode === 'multi' && selectedIds.includes(bay.id)) tagText = 'TAGGED';
      if (model.actionMode === 'order') {
        const orderPos = orderedIds.indexOf(bay.id);
        if (orderPos >= 0) tagText = '#' + (orderPos + 1);
      }
      if (tag) {
        tag.textContent = tagText;
        tag.classList.toggle('is-hidden', !tagText);
      }
      btn.classList.toggle('is-ready', p.index === idx && p.ready);
      btn.classList.toggle('is-near', p.index === idx && !p.ready);
      btn.classList.toggle('is-selected', Boolean(tagText));
    });

    gearEl.textContent = vehicle.speed > 2 ? 'D' : vehicle.speed < -2 ? 'R' : 'N';
    speedEl.textContent = String(Math.min(60, Math.round((Math.abs(vehicle.speed) * 60) / 190)));
    stateEl.textContent = submitted ? 'PARKED' : p.ready ? 'PARK READY' : waypoints.length ? 'AUTO DRIVE' : p.index >= 0 ? 'IN BAY' : 'DRIVING';
    parkBtn.disabled = submitted || paused || !p.ready;
    resetBtn.disabled = submitted || paused;
  }

  function assistTo(index) {
    if (submitted || paused || !model.bays[index]) return;
    waypoints = assistedRoute(vehicle, track, index);
    assistedIndex = index;
    setToast('Auto-driving toward Bay ' + (index + 1) + '. Press PARK once inside.');
    renderWorld();
  }

  function handleParkConfirm() {
    if (submitted || paused) return;
    const p = parkingStatus(vehicle, track);
    if (!p.ready) {
      setToast(p.reason, 'error');
      return;
    }
    const chosenBay = model.bays[p.index];
    if (!chosenBay) return;

    if (model.actionMode === 'single') {
      submitted = true;
      setToast('Parked in Bay ' + (p.index + 1) + '!', 'success');
      renderWorld();
      submit({ kind: 'single_choice', choiceId: chosenBay.id });
      return;
    }

    if (model.actionMode === 'multi') {
      if (selectedIds.includes(chosenBay.id)) {
        selectedIds = selectedIds.filter((id) => id !== chosenBay.id);
        setToast('Removed Bay ' + (p.index + 1) + '.');
      } else {
        selectedIds = selectedIds.concat([chosenBay.id]);
        setToast('Tagged Bay ' + (p.index + 1) + '. Click Submit or tag more.');
      }
      updatePromptAndInlineUi();
      renderWorld();
      return;
    }

    if (model.actionMode === 'flashcard') {
      if (chosenBay.id === '__flip__') {
        flipped = !flipped;
        updatePromptAndInlineUi();
        setToast(flipped ? 'Back revealed! Drive to Bay 2 to complete.' : 'Front shown.', 'success');
        renderModal();
      } else {
        submitted = true;
        renderWorld();
        submit({ kind: 'flashcard', reviewed: true });
      }
      return;
    }

    if (model.actionMode === 'input_numeric') {
      if (chosenBay.id === '__clear__') {
        inputValues = [''];
        updatePromptAndInlineUi();
        setToast('Input cleared.');
        return;
      }
      submitted = true;
      renderWorld();
      submit({ kind: 'numeric', rawValue: String(inputValues[0] || '') });
      return;
    }

    if (model.actionMode === 'input_blanks') {
      if (chosenBay.id === '__info__') {
        openModal();
        return;
      }
      submitted = true;
      renderWorld();
      submit({ kind: 'exact_text', answers: inputValues.slice() });
      return;
    }

    if (model.actionMode === 'order') {
      if (orderedIds.includes(chosenBay.id)) {
        orderedIds = orderedIds.filter((id) => id !== chosenBay.id);
      } else {
        orderedIds = orderedIds.concat([chosenBay.id]);
      }
      updatePromptAndInlineUi();
      renderWorld();
      if (orderedIds.length === model.bays.length) {
        submitted = true;
        renderWorld();
        submit({ kind: 'sequence_order', order: orderedIds.slice() });
      }
      return;
    }

    if (model.actionMode === 'pair_left') {
      const currentLeft = model.steps[stepIdx];
      if (!currentLeft) return;
      pairsMap[currentLeft.id] = chosenBay.id;
      stepIdx += 1;
      if (stepIdx >= model.steps.length) {
        submitted = true;
        renderWorld();
        submit({
          kind: 'matching_pairs',
          pairs: Object.entries(pairsMap).map(([left, right]) => ({ left, right })),
        });
      } else {
        vehicle = startingCar(track);
        waypoints = [];
        updatePromptAndInlineUi();
        setToast('Paired! Next: ' + model.steps[stepIdx].label, 'success');
        renderWorld();
      }
      return;
    }

    if (model.actionMode === 'pair_coords') {
      const currentY = model.steps[stepIdx];
      if (!currentY) return;
      coordPairs.push({ y: currentY.numVal, x: chosenBay.numVal });
      stepIdx += 1;
      if (stepIdx >= model.steps.length) {
        submitted = true;
        renderWorld();
        submit({ kind: 'coordinate_pairs', pairs: coordPairs.slice() });
      } else {
        vehicle = startingCar(track);
        waypoints = [];
        updatePromptAndInlineUi();
        setToast('Connected! Next: ' + model.steps[stepIdx].label, 'success');
        renderWorld();
      }
    }
  }

  function syncCmds() {
    for (const cmd of ['forward', 'reverse', 'left', 'right', 'brake']) {
      const keyMatch = Array.from(heldKeys).some((k) => keyMap[k] === cmd);
      const ptrMatch = Array.from(pointerCmds.values()).includes(cmd);
      cmdState[cmd] = keyMatch || ptrMatch;
    }
    if (Object.values(cmdState).some(Boolean) && waypoints.length) {
      waypoints = [];
      assistedIndex = -1;
    }
  }

  function releaseAll() {
    heldKeys.clear();
    pointerCmds.clear();
    syncCmds();
    shell.querySelectorAll('.sv-park-dir').forEach((b) => b.classList.remove('is-held'));
  }

  function openModal() {
    paused = true;
    releaseAll();
    renderModal();
    modalBackdrop.classList.remove('is-hidden');
  }

  function closeModal() {
    paused = false;
    modalBackdrop.classList.add('is-hidden');
    prevTime = 0;
  }

  shell.querySelectorAll('.sv-park-dir').forEach((btn) => {
    const cmd = btn.getAttribute('data-cmd');
    btn.addEventListener('pointerdown', (e) => {
      if (submitted || paused) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch {}
      pointerCmds.set(e.pointerId, cmd);
      btn.classList.add('is-held');
      syncCmds();
    });
    const rel = (e) => {
      if (!pointerCmds.has(e.pointerId)) return;
      pointerCmds.delete(e.pointerId);
      if (!Array.from(pointerCmds.values()).includes(cmd)) btn.classList.remove('is-held');
      syncCmds();
    };
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
    btn.addEventListener('lostpointercapture', rel);
  });

  parkBtn.addEventListener('click', handleParkConfirm);
  resetBtn.addEventListener('click', () => {
    if (submitted) return;
    vehicle = startingCar(track);
    waypoints = [];
    assistedIndex = -1;
    setToast('Car returned to START.');
    renderWorld();
  });
  infoBtn.addEventListener('click', openModal);
  modalCloseBtn.addEventListener('click', closeModal);
  modalResumeBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('pointerdown', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  const onKeyDown = (e) => {
    if (!container.isConnected) { cleanup(); return; }
    const tag = String((e.target && e.target.tagName) || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape' && !paused) return;
    if (e.key === 'Escape' && paused) { e.preventDefault(); closeModal(); return; }
    const k = e.key.toLowerCase();
    if (k === 'i' && !e.repeat) { e.preventDefault(); paused ? closeModal() : openModal(); return; }
    if (paused || submitted) return;
    if (keyMap[k]) {
      e.preventDefault();
      heldKeys.add(k);
      syncCmds();
    } else if (k === 'p' && !e.repeat) {
      e.preventDefault();
      handleParkConfirm();
    } else if (k === 'r' && !e.repeat) {
      e.preventDefault();
      vehicle = startingCar(track);
      waypoints = [];
      renderWorld();
    }
  };

  const onKeyUp = (e) => {
    const k = e.key.toLowerCase();
    if (heldKeys.delete(k)) syncCmds();
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', releaseAll);

  let resizeObs = null;
  if (typeof ResizeObserver === 'function' && viewport instanceof Element) {
    resizeObs = new ResizeObserver(() => positionCamera());
    resizeObs.observe(viewport);
  } else {
    window.addEventListener('resize', positionCamera);
  }

  function cleanup() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (collisionTimer) clearTimeout(collisionTimer);
    if (resizeObs) resizeObs.disconnect();
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', releaseAll);
    window.removeEventListener('resize', positionCamera);
  }

  function tick(now) {
    if (!container.isConnected) {
      cleanup();
      return;
    }
    if (!paused && !submitted) {
      const dt = Math.min(0.05, prevTime ? (now - prevTime) / 1000 : 0.016);
      prevTime = now;
      movingCars = stepTraffic(movingCars, dt, track);
      if (waypoints.length) {
        const res = driveAssisted(vehicle, waypoints, dt);
        vehicle = res.car;
        waypoints = res.waypoints;
        if (!waypoints.length) assistedIndex = -1;
      } else {
        vehicle = stepDriving(vehicle, cmdState, dt, track);
      }
      if (hitTraffic(vehicle, movingCars)) {
        vehicle = startingCar(track);
        waypoints = [];
        assistedIndex = -1;
        setToast('Traffic collision! Returned to START.', 'error');
        collisionTimer = setTimeout(() => {
          if (container.isConnected && !submitted) setToast('Watch the moving cars as you approach a bay.');
        }, 1800);
      }
      renderWorld();
    } else {
      prevTime = now;
    }
    rafId = requestAnimationFrame(tick);
  }

  updatePromptAndInlineUi();
  renderWorld();
  rafId = requestAnimationFrame(tick);
}
`;
}

function buildReactEntry(itemType: StudyItemType): string {
  return `import React, { useEffect, useMemo, useRef, useState } from 'react';
import './styles.css';
import {
  TRACK_HEIGHT,
  assistedRoute,
  buildParkingModel,
  buildTrack,
  createTraffic,
  driveAssisted,
  hitTraffic,
  parkingStatus,
  startingCar,
  stepDriving,
  stepTraffic,
} from './helpers.js';

// Web Framework: React 19 (JSX + Hooks)
// Supported Study Item Type: ${itemType}

export default function Game({ item, submit }) {
  const model = useMemo(() => buildParkingModel(item), [item]);
  const track = useMemo(() => buildTrack(model.bays.length), [model.bays.length]);

  const viewportRef = useRef(null);
  const simRef = useRef({
    car: startingCar(track),
    traffic: createTraffic(track),
    waypoints: [],
    heldKeys: new Set(),
    pointerCmds: new Map(),
    cmds: { forward: false, reverse: false, left: false, right: false, brake: false },
  });

  const [cam, setCam] = useState({ ox: 0, oy: 0, scale: 0.5 });
  const [frameTick, setFrameTick] = useState(0);
  const [paused, setPaused] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [pairsMap, setPairsMap] = useState({});
  const [coordPairs, setCoordPairs] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [orderedIds, setOrderedIds] = useState([]);
  const [inputValues, setInputValues] = useState(() => model.blanks.map(() => ''));
  const [toast, setToast] = useState({ text: 'Steer into a numbered bay and press PARK.', kind: 'normal' });

  const recomputeCam = () => {
    const el = viewportRef.current;
    if (!(el instanceof Element)) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const car = simRef.current.car;
    const scale = Math.max(w / track.width, h / TRACK_HEIGHT);
    const ww = track.width * scale;
    const wh = TRACK_HEIGHT * scale;
    const ox = ww <= w ? (w - ww) / 2 : Math.max(w - ww, Math.min(0, w / 2 - car.x * scale));
    const oy = wh <= h ? (h - wh) / 2 : Math.max(h - wh, Math.min(0, h / 2 - car.y * scale));
    setCam({ ox, oy, scale });
  };

  useEffect(() => {
    const el = viewportRef.current;
    recomputeCam();
    let ro = null;
    if (typeof ResizeObserver === 'function' && el instanceof Element) {
      ro = new ResizeObserver(recomputeCam);
      ro.observe(el);
    } else {
      window.addEventListener('resize', recomputeCam);
    }
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', recomputeCam);
    };
  }, [track]);

  useEffect(() => {
    let raf = 0;
    let prev = 0;
    const keyMap = {
      arrowup: 'forward', w: 'forward',
      arrowdown: 'reverse', s: 'reverse',
      arrowleft: 'left', a: 'left',
      arrowright: 'right', d: 'right',
      ' ': 'brake', b: 'brake',
    };
    const syncCmds = () => {
      const sim = simRef.current;
      for (const cmd of ['forward', 'reverse', 'left', 'right', 'brake']) {
        const k = Array.from(sim.heldKeys).some((x) => keyMap[x] === cmd);
        const p = Array.from(sim.pointerCmds.values()).includes(cmd);
        sim.cmds[cmd] = k || p;
      }
      if (Object.values(sim.cmds).some(Boolean) && sim.waypoints.length) sim.waypoints = [];
    };

    const onKeyDown = (e) => {
      const tag = String((e.target && e.target.tagName) || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'i' && !e.repeat) {
        e.preventDefault();
        setPaused((v) => !v);
        return;
      }
      if (paused || submitted) return;
      if (keyMap[k]) {
        e.preventDefault();
        simRef.current.heldKeys.add(k);
        syncCmds();
      } else if (k === 'r' && !e.repeat) {
        e.preventDefault();
        simRef.current.car = startingCar(track);
        simRef.current.waypoints = [];
      }
    };
    const onKeyUp = (e) => {
      if (simRef.current.heldKeys.delete(e.key.toLowerCase())) syncCmds();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const loop = (now) => {
      if (!paused && !submitted) {
        const dt = Math.min(0.05, prev ? (now - prev) / 1000 : 0.016);
        prev = now;
        const sim = simRef.current;
        sim.traffic = stepTraffic(sim.traffic, dt, track);
        if (sim.waypoints.length) {
          const res = driveAssisted(sim.car, sim.waypoints, dt);
          sim.car = res.car;
          sim.waypoints = res.waypoints;
        } else {
          sim.car = stepDriving(sim.car, sim.cmds, dt, track);
        }
        if (hitTraffic(sim.car, sim.traffic)) {
          sim.car = startingCar(track);
          sim.waypoints = [];
          setToast({ text: 'Traffic collision! Returned to START.', kind: 'error' });
        }
        recomputeCam();
        setFrameTick((t) => (t + 1) % 100000);
      } else {
        prev = now;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [paused, submitted, track]);

  const sim = simRef.current;
  const pStatus = parkingStatus(sim.car, track);

  const assistTo = (idx) => {
    if (submitted || paused) return;
    sim.waypoints = assistedRoute(sim.car, track, idx);
    setToast({ text: 'Auto-driving to Bay ' + (idx + 1) + '.', kind: 'normal' });
  };

  const handlePark = () => {
    if (submitted || paused) return;
    if (!pStatus.ready) {
      setToast({ text: pStatus.reason, kind: 'error' });
      return;
    }
    const chosen = model.bays[pStatus.index];
    if (!chosen) return;
    if (model.actionMode === 'single') {
      setSubmitted(true);
      submit({ kind: 'single_choice', choiceId: chosen.id });
    } else if (model.actionMode === 'multi') {
      setSelectedIds((prev) => prev.includes(chosen.id) ? prev.filter((x) => x !== chosen.id) : prev.concat([chosen.id]));
    } else if (model.actionMode === 'flashcard') {
      if (chosen.id === '__flip__') {
        setFlipped((f) => !f);
        setToast({ text: 'Card flipped! Park in Bay 2 to complete.', kind: 'success' });
      } else {
        setSubmitted(true);
        submit({ kind: 'flashcard', reviewed: true });
      }
    } else if (model.actionMode === 'input_numeric') {
      if (chosen.id === '__clear__') {
        setInputValues(['']);
      } else {
        setSubmitted(true);
        submit({ kind: 'numeric', rawValue: String(inputValues[0] || '') });
      }
    } else if (model.actionMode === 'input_blanks') {
      if (chosen.id === '__info__') setPaused(true);
      else {
        setSubmitted(true);
        submit({ kind: 'exact_text', answers: inputValues.slice() });
      }
    } else if (model.actionMode === 'order') {
      const next = orderedIds.includes(chosen.id) ? orderedIds.filter((x) => x !== chosen.id) : orderedIds.concat([chosen.id]);
      setOrderedIds(next);
      if (next.length === model.bays.length) {
        setSubmitted(true);
        submit({ kind: 'sequence_order', order: next });
      }
    } else if (model.actionMode === 'pair_left') {
      const step = model.steps[stepIdx];
      if (!step) return;
      const nextMap = { ...pairsMap, [step.id]: chosen.id };
      setPairsMap(nextMap);
      if (stepIdx + 1 >= model.steps.length) {
        setSubmitted(true);
        submit({ kind: 'matching_pairs', pairs: Object.entries(nextMap).map(([left, right]) => ({ left, right })) });
      } else {
        setStepIdx(stepIdx + 1);
        sim.car = startingCar(track);
        sim.waypoints = [];
      }
    } else if (model.actionMode === 'pair_coords') {
      const step = model.steps[stepIdx];
      if (!step) return;
      const nextPairs = coordPairs.concat([{ y: step.numVal, x: chosen.numVal }]);
      setCoordPairs(nextPairs);
      if (stepIdx + 1 >= model.steps.length) {
        setSubmitted(true);
        submit({ kind: 'coordinate_pairs', pairs: nextPairs });
      } else {
        setStepIdx(stepIdx + 1);
        sim.car = startingCar(track);
        sim.waypoints = [];
      }
    }
  };

  const holdPtr = (cmd, e) => {
    if (submitted || paused) return;
    e.preventDefault();
    simRef.current.pointerCmds.set(e.pointerId, cmd);
    simRef.current.cmds[cmd] = true;
    if (simRef.current.waypoints.length) simRef.current.waypoints = [];
  };
  const releasePtr = (cmd, e) => {
    if (!simRef.current.pointerCmds.has(e.pointerId)) return;
    simRef.current.pointerCmds.delete(e.pointerId);
    simRef.current.cmds[cmd] = Array.from(simRef.current.pointerCmds.values()).includes(cmd);
  };

  const promptLine = model.actionMode === 'flashcard'
    ? (flipped ? 'BACK: ' + model.backText : 'FRONT: ' + model.heading)
    : model.actionMode === 'pair_left' || model.actionMode === 'pair_coords'
    ? ('Step ' + (stepIdx + 1) + '/' + model.steps.length + ': ' + (model.steps[stepIdx] ? model.steps[stepIdx].label : '') + ' -> park in match')
    : model.heading;

  return (
    <main className="sv-park-shell" data-tick={frameTick}>
      <div ref={viewportRef} className="sv-park-viewport" tabIndex={0}>
        <div
          className="sv-park-lot"
          style={{
            width: track.width + 'px',
            height: track.height + 'px',
            transform: 'translate3d(' + cam.ox.toFixed(1) + 'px,' + cam.oy.toFixed(1) + 'px,0) scale(' + cam.scale.toFixed(4) + ')',
          }}
        >
          <div className="sv-park-bays">
            {model.bays.map((b, idx) => {
              const isTagged = selectedIds.includes(b.id) || orderedIds.includes(b.id);
              const cls = 'sv-park-bay' +
                (pStatus.index === idx && pStatus.ready ? ' is-ready' : pStatus.index === idx ? ' is-near' : '') +
                (isTagged ? ' is-selected' : '');
              return (
                <button key={b.id + '_' + idx} type="button" className={cls} onClick={() => assistTo(idx)}>
                  <span className="sv-park-bay-badge">{b.badge}</span>
                  <span className="sv-park-bay-caption">{b.label}</span>
                </button>
              );
            })}
          </div>
          <div className="sv-park-divider" />
          <div className="sv-park-lane sv-park-lane--1" />
          <div className="sv-park-lane sv-park-lane--2" />
          <div className="sv-park-lane sv-park-lane--3" />
          <div className="sv-park-lane sv-park-lane--4" />
          <div className="sv-park-lane sv-park-lane--5" />
          <div className="sv-park-start">START</div>
          <div className="sv-park-traffic">
            {sim.traffic.map((npc, idx) => (
              <div
                key={npc.id}
                className={'sv-park-npc sv-park-npc--' + ((idx % 5) + 1)}
                style={{
                  left: (npc.x / track.width) * 100 + '%',
                  top: (npc.y / TRACK_HEIGHT) * 100 + '%',
                  transform: 'translate(-50%,-50%) rotate(' + (npc.direction > 0 ? 90 : -90) + 'deg)',
                }}
              >
                <span className="sv-park-npc-body" />
              </div>
            ))}
          </div>
          <div
            className={'sv-park-car' + (submitted ? ' is-parked' : '')}
            style={{
              left: (sim.car.x / track.width) * 100 + '%',
              top: (sim.car.y / TRACK_HEIGHT) * 100 + '%',
              transform: 'translate(-50%,-50%) rotate(' + sim.car.heading.toFixed(1) + 'deg)',
            }}
          >
            <span className="sv-park-wheel sv-park-wheel-tl" />
            <span className="sv-park-wheel sv-park-wheel-tr" />
            <span className="sv-park-wheel sv-park-wheel-bl" />
            <span className="sv-park-wheel sv-park-wheel-br" />
            <span className="sv-park-car-body">
              <span className="sv-park-car-hood" />
              <span className="sv-park-car-windshield" />
              <span className="sv-park-car-roof">★</span>
              <span className="sv-park-car-rear" />
            </span>
          </div>
        </div>
      </div>

      <header className="sv-park-hud">
        <div className="sv-park-brand">
          <span className="sv-park-mark">P</span>
          <div className="sv-park-brand-text">
            <h1 className="sv-park-title">CAR PARKING</h1>
            <div className="sv-park-sub">{model.modeLabel}</div>
          </div>
        </div>
        <div className="sv-park-instruments">
          <div className="sv-park-stat"><span>GEAR</span><strong>{sim.car.speed > 2 ? 'D' : sim.car.speed < -2 ? 'R' : 'N'}</strong></div>
          <div className="sv-park-stat"><span>SPD</span><strong>{Math.min(60, Math.round(Math.abs(sim.car.speed) * 60 / 190))}</strong></div>
          <div className="sv-park-stat sv-park-stat--state"><span>STATE</span><strong>{submitted ? 'PARKED' : pStatus.ready ? 'PARK READY' : 'DRIVING'}</strong></div>
        </div>
        <button type="button" className="sv-park-info-btn" onClick={() => setPaused(true)} aria-label="Question details">i</button>
      </header>

      <div className="sv-park-prompt-bar">
        <div className="sv-park-prompt-text">{promptLine}</div>
        <div className="sv-park-inline-inputs">
          {model.blanks.map((b, i) => (
            <input
              key={b.id || i}
              type="text"
              className="sv-park-input"
              placeholder={b.placeholder || 'Type answer...'}
              value={inputValues[i] || ''}
              onChange={(e) => setInputValues((prev) => prev.map((v, k) => k === i ? e.target.value : v))}
            />
          ))}
          {model.actionMode === 'multi' && selectedIds.length > 0 ? (
            <button type="button" className="sv-park-action-chip" onClick={() => { setSubmitted(true); submit({ kind: 'multiple_select', choiceIds: selectedIds }); }}>
              Submit ({selectedIds.length})
            </button>
          ) : null}
        </div>
      </div>

      <div className={'sv-park-toast' + (toast.kind === 'error' ? ' is-error' : toast.kind === 'success' ? ' is-success' : '')}>{toast.text}</div>

      <div className="sv-park-controls">
        <div className="sv-park-dpad">
          <button type="button" className="sv-park-dir up" onPointerDown={(e) => holdPtr('forward', e)} onPointerUp={(e) => releasePtr('forward', e)} onPointerCancel={(e) => releasePtr('forward', e)}>↑</button>
          <button type="button" className="sv-park-dir left" onPointerDown={(e) => holdPtr('left', e)} onPointerUp={(e) => releasePtr('left', e)} onPointerCancel={(e) => releasePtr('left', e)}>←</button>
          <button type="button" className="sv-park-dir brake" onPointerDown={(e) => holdPtr('brake', e)} onPointerUp={(e) => releasePtr('brake', e)} onPointerCancel={(e) => releasePtr('brake', e)}>■</button>
          <button type="button" className="sv-park-dir right" onPointerDown={(e) => holdPtr('right', e)} onPointerUp={(e) => releasePtr('right', e)} onPointerCancel={(e) => releasePtr('right', e)}>→</button>
          <button type="button" className="sv-park-dir down" onPointerDown={(e) => holdPtr('reverse', e)} onPointerUp={(e) => releasePtr('reverse', e)} onPointerCancel={(e) => releasePtr('reverse', e)}>↓</button>
        </div>
        <div className="sv-park-actions">
          <button type="button" className="sv-park-submit-btn" disabled={submitted || paused || !pStatus.ready} onClick={handlePark}>P PARK</button>
          <button type="button" className="sv-park-reset-btn" disabled={submitted || paused} onClick={() => { simRef.current.car = startingCar(track); simRef.current.waypoints = []; }}>↺ Reset</button>
        </div>
      </div>

      {paused ? (
        <div className="sv-park-modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) setPaused(false); }}>
          <section className="sv-park-modal" role="dialog" aria-modal="true">
            <header className="sv-park-modal-head">
              <h2>Question &amp; Parking Bays</h2>
              <button type="button" className="sv-park-modal-close" onClick={() => setPaused(false)}>×</button>
            </header>
            <div className="sv-park-modal-body">
              <p className="sv-park-modal-q">{model.heading}</p>
              <ul className="sv-park-modal-list">
                {model.bays.map((b, idx) => (
                  <li key={b.id + '_' + idx}>
                    <button type="button" className="sv-park-modal-item" onClick={() => { setPaused(false); assistTo(idx); }}>
                      <span className="sv-park-modal-num">{b.badge}</span>
                      <span>{b.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div className="sv-park-modal-foot">
              <button type="button" className="sv-park-modal-resume" onClick={() => setPaused(false)}>Back to Driving</button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
`;
}

function buildCanvas2DEntry(itemType: StudyItemType): string {
  return `import './styles.css';
import {
  TRACK_HEIGHT,
  assistedRoute,
  buildParkingModel,
  buildTrack,
  createTraffic,
  driveAssisted,
  hitTraffic,
  parkingStatus,
  startingCar,
  stepDriving,
  stepTraffic,
} from './helpers.js';

// Web Framework: HTML5 Canvas 2D Game Engine
// Supported Study Item Type: ${itemType}

export function renderGame(ctx) {
  const { item, container, canvas, g, submit, onFrame, onPointer, onKey } = ctx;
  const model = buildParkingModel(item);
  const track = buildTrack(model.bays.length);
  let vehicle = startingCar(track);
  let movingCars = createTraffic(track);
  let waypoints = [];
  let paused = false;
  let submitted = false;
  let flipped = false;
  let stepIdx = 0;
  let pairsMap = {};
  let coordPairs = [];
  let selectedIds = [];
  let orderedIds = [];
  let inputValues = model.blanks.map(() => '');
  let cam = { ox: 0, oy: 0, scale: 0.4 };
  let toastText = 'Click a bay for auto-drive or steer with arrows, then press PARK.';
  const heldKeys = new Set();
  const pointerCmds = new Map();
  const cmdState = { forward: false, reverse: false, left: false, right: false, brake: false };
  const keyMap = {
    arrowup: 'forward', w: 'forward',
    arrowdown: 'reverse', s: 'reverse',
    arrowleft: 'left', a: 'left',
    arrowright: 'right', d: 'right',
    ' ': 'brake', b: 'brake',
  };

  container.className = 'sv-park-shell';
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:pointer;z-index:1;';

  const hudOverlay = document.createElement('div');
  hudOverlay.innerHTML = \`
    <header class="sv-park-hud">
      <div class="sv-park-brand">
        <span class="sv-park-mark">P</span>
        <div class="sv-park-brand-text">
          <h1 class="sv-park-title">CAR PARKING · 2D</h1>
          <div class="sv-park-sub" data-role="mode"></div>
        </div>
      </div>
      <div class="sv-park-instruments">
        <div class="sv-park-stat"><span>SPD</span><strong data-role="speed">0</strong></div>
        <div class="sv-park-stat sv-park-stat--state"><span>STATE</span><strong data-role="state">READY</strong></div>
      </div>
      <button type="button" class="sv-park-info-btn" data-role="info">i</button>
    </header>
    <div class="sv-park-prompt-bar">
      <div class="sv-park-prompt-text" data-role="prompt"></div>
      <div class="sv-park-inline-inputs" data-role="inputs"></div>
    </div>
    <div class="sv-park-toast" data-role="toast"></div>
    <div class="sv-park-controls">
      <div class="sv-park-dpad">
        <button type="button" class="sv-park-dir up" data-cmd="forward">↑</button>
        <button type="button" class="sv-park-dir left" data-cmd="left">←</button>
        <button type="button" class="sv-park-dir brake" data-cmd="brake">■</button>
        <button type="button" class="sv-park-dir right" data-cmd="right">→</button>
        <button type="button" class="sv-park-dir down" data-cmd="reverse">↓</button>
      </div>
      <div class="sv-park-actions">
        <button type="button" class="sv-park-submit-btn" data-role="park" disabled>P PARK</button>
        <button type="button" class="sv-park-reset-btn" data-role="reset">↺ Reset</button>
      </div>
    </div>
    <div class="sv-park-modal-backdrop is-hidden" data-role="modal">
      <section class="sv-park-modal" role="dialog" aria-modal="true">
        <header class="sv-park-modal-head">
          <h2>Question &amp; Bays</h2>
          <button type="button" class="sv-park-modal-close" data-role="close">×</button>
        </header>
        <div class="sv-park-modal-body">
          <p class="sv-park-modal-q" data-role="mq"></p>
          <ul class="sv-park-modal-list" data-role="mlist"></ul>
        </div>
        <div class="sv-park-modal-foot">
          <button type="button" class="sv-park-modal-resume" data-role="resume">Back to Driving</button>
        </div>
      </section>
    </div>
  \`;
  container.appendChild(hudOverlay);

  const speedEl = hudOverlay.querySelector('[data-role="speed"]');
  const stateEl = hudOverlay.querySelector('[data-role="state"]');
  const modeEl = hudOverlay.querySelector('[data-role="mode"]');
  const promptEl = hudOverlay.querySelector('[data-role="prompt"]');
  const inputsEl = hudOverlay.querySelector('[data-role="inputs"]');
  const toastEl = hudOverlay.querySelector('[data-role="toast"]');
  const parkBtn = hudOverlay.querySelector('[data-role="park"]');
  const resetBtn = hudOverlay.querySelector('[data-role="reset"]');
  const modal = hudOverlay.querySelector('[data-role="modal"]');
  modeEl.textContent = model.modeLabel;

  const refreshHud = () => {
    const p = parkingStatus(vehicle, track);
    speedEl.textContent = String(Math.min(60, Math.round(Math.abs(vehicle.speed) * 60 / 190)));
    stateEl.textContent = submitted ? 'PARKED' : p.ready ? 'PARK READY' : 'DRIVING';
    parkBtn.disabled = submitted || paused || !p.ready;
    toastEl.textContent = toastText;
    if (model.actionMode === 'flashcard') promptEl.textContent = flipped ? 'BACK: ' + model.backText : 'FRONT: ' + model.heading;
    else if (model.actionMode === 'pair_left' || model.actionMode === 'pair_coords') {
      const s = model.steps[stepIdx];
      promptEl.textContent = s ? 'Step ' + (stepIdx + 1) + '/' + model.steps.length + ': ' + s.label : model.heading;
    } else promptEl.textContent = model.heading;
  };

  const renderInputs = () => {
    inputsEl.innerHTML = '';
    model.blanks.forEach((b, i) => {
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'sv-park-input';
      inp.placeholder = b.placeholder || 'Answer...';
      inp.value = inputValues[i] || '';
      inp.addEventListener('input', (e) => { inputValues[i] = e.target.value; });
      inputsEl.appendChild(inp);
    });
    if (model.actionMode === 'multi' && selectedIds.length > 0) {
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'sv-park-action-chip';
      go.textContent = 'Submit (' + selectedIds.length + ')';
      go.addEventListener('click', () => { setSubmittedTrue(); submit({ kind: 'multiple_select', choiceIds: selectedIds }); });
      inputsEl.appendChild(go);
    }
  };
  function setSubmittedTrue() { submitted = true; }

  const confirmPark = () => {
    if (submitted || paused) return;
    const p = parkingStatus(vehicle, track);
    if (!p.ready) { toastText = p.reason; return; }
    const bay = model.bays[p.index];
    if (!bay) return;
    if (model.actionMode === 'single') { submitted = true; submit({ kind: 'single_choice', choiceId: bay.id }); }
    else if (model.actionMode === 'multi') {
      selectedIds = selectedIds.includes(bay.id) ? selectedIds.filter((x) => x !== bay.id) : selectedIds.concat([bay.id]);
      renderInputs();
    } else if (model.actionMode === 'flashcard') {
      if (bay.id === '__flip__') { flipped = !flipped; toastText = 'Card flipped! Park in Bay 2 to finish.'; }
      else { submitted = true; submit({ kind: 'flashcard', reviewed: true }); }
    } else if (model.actionMode === 'input_numeric') {
      if (bay.id === '__clear__') { inputValues = ['']; renderInputs(); }
      else { submitted = true; submit({ kind: 'numeric', rawValue: String(inputValues[0] || '') }); }
    } else if (model.actionMode === 'input_blanks') {
      if (bay.id === '__info__') openModal();
      else { submitted = true; submit({ kind: 'exact_text', answers: inputValues.slice() }); }
    } else if (model.actionMode === 'order') {
      orderedIds = orderedIds.includes(bay.id) ? orderedIds.filter((x) => x !== bay.id) : orderedIds.concat([bay.id]);
      if (orderedIds.length === model.bays.length) { submitted = true; submit({ kind: 'sequence_order', order: orderedIds }); }
    } else if (model.actionMode === 'pair_left') {
      const st = model.steps[stepIdx];
      if (!st) return;
      pairsMap[st.id] = bay.id;
      stepIdx += 1;
      if (stepIdx >= model.steps.length) { submitted = true; submit({ kind: 'matching_pairs', pairs: Object.entries(pairsMap).map(([left, right]) => ({ left, right })) }); }
      else { vehicle = startingCar(track); waypoints = []; }
    } else if (model.actionMode === 'pair_coords') {
      const st = model.steps[stepIdx];
      if (!st) return;
      coordPairs.push({ y: st.numVal, x: bay.numVal });
      stepIdx += 1;
      if (stepIdx >= model.steps.length) { submitted = true; submit({ kind: 'coordinate_pairs', pairs: coordPairs }); }
      else { vehicle = startingCar(track); waypoints = []; }
    }
    refreshHud();
  };

  function openModal() {
    paused = true;
    hudOverlay.querySelector('[data-role="mq"]').textContent = model.heading;
    const ul = hudOverlay.querySelector('[data-role="mlist"]');
    ul.replaceChildren(...model.bays.map((b, idx) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-park-modal-item';
      btn.innerHTML = '<span class="sv-park-modal-num"></span><span></span>';
      btn.children[0].textContent = b.badge;
      btn.children[1].textContent = b.label;
      btn.addEventListener('click', () => {
        paused = false;
        modal.classList.add('is-hidden');
        waypoints = assistedRoute(vehicle, track, idx);
      });
      li.appendChild(btn);
      return li;
    }));
    modal.classList.remove('is-hidden');
  }

  hudOverlay.querySelector('[data-role="info"]').addEventListener('click', openModal);
  hudOverlay.querySelector('[data-role="close"]').addEventListener('click', () => { paused = false; modal.classList.add('is-hidden'); });
  hudOverlay.querySelector('[data-role="resume"]').addEventListener('click', () => { paused = false; modal.classList.add('is-hidden'); });
  parkBtn.addEventListener('click', confirmPark);
  resetBtn.addEventListener('click', () => { vehicle = startingCar(track); waypoints = []; });

  hudOverlay.querySelectorAll('.sv-park-dir').forEach((btn) => {
    const cmd = btn.getAttribute('data-cmd');
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      pointerCmds.set(e.pointerId, cmd);
      cmdState[cmd] = true;
      waypoints = [];
    });
    const rel = (e) => {
      if (!pointerCmds.has(e.pointerId)) return;
      pointerCmds.delete(e.pointerId);
      cmdState[cmd] = Array.from(pointerCmds.values()).includes(cmd);
    };
    btn.addEventListener('pointerup', rel);
    btn.addEventListener('pointercancel', rel);
  });

  onKey((rawKey) => {
    const k = String(rawKey || '').toLowerCase();
    if (k === 'i') { openModal(); return; }
    if (k === 'p') { confirmPark(); return; }
    if (k === 'r') { vehicle = startingCar(track); waypoints = []; return; }
    if (keyMap[k]) {
      heldKeys.add(k);
      cmdState[keyMap[k]] = true;
      waypoints = [];
    }
  });

  const handleKeyUp = (e) => {
    const k = e.key.toLowerCase();
    if (heldKeys.delete(k) && keyMap[k]) {
      const cmd = keyMap[k];
      cmdState[cmd] = Array.from(heldKeys).some((x) => keyMap[x] === cmd) || Array.from(pointerCmds.values()).includes(cmd);
    }
  };
  window.addEventListener('keyup', handleKeyUp);

  onPointer((px, py) => {
    if (paused || submitted) return;
    const wx = (px - cam.ox) / cam.scale;
    const wy = (py - cam.oy) / cam.scale;
    const hitBay = track.bays.find((b) => wx >= b.x && wx <= b.x + b.width && wy >= b.minY && wy <= b.maxY);
    if (hitBay) {
      waypoints = assistedRoute(vehicle, track, hitBay.index);
      toastText = 'Auto-driving to Bay ' + (hitBay.index + 1);
    }
  });

  renderInputs();

  onFrame((dt) => {
    if (!container.isConnected) {
      window.removeEventListener('keyup', handleKeyUp);
      return;
    }
    const w = Math.max(320, canvas.clientWidth || 560);
    const h = Math.max(240, canvas.clientHeight || 340);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!paused && !submitted) {
      movingCars = stepTraffic(movingCars, dt, track);
      if (waypoints.length) {
        const res = driveAssisted(vehicle, waypoints, dt);
        vehicle = res.car;
        waypoints = res.waypoints;
      } else {
        vehicle = stepDriving(vehicle, cmdState, dt, track);
      }
      if (hitTraffic(vehicle, movingCars)) {
        vehicle = startingCar(track);
        waypoints = [];
        toastText = 'Traffic collision! Returned to START.';
      }
    }

    const scale = Math.max(w / track.width, h / TRACK_HEIGHT);
    const ww = track.width * scale;
    const wh = TRACK_HEIGHT * scale;
    const ox = ww <= w ? (w - ww) / 2 : Math.max(w - ww, Math.min(0, w / 2 - vehicle.x * scale));
    const oy = wh <= h ? (h - wh) / 2 : Math.max(h - wh, Math.min(0, h / 2 - vehicle.y * scale));
    cam = { ox, oy, scale };

    g.clearRect(0, 0, w, h);
    g.fillStyle = '#070d1b';
    g.fillRect(0, 0, w, h);

    g.save();
    g.translate(ox, oy);
    g.scale(scale, scale);

    g.fillStyle = '#1a2d42';
    g.fillRect(0, 0, track.width, TRACK_HEIGHT);

    // Painted lane lines
    g.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    g.setLineDash([28, 22]);
    g.lineWidth = 4;
    [382, 477, 572, 667, 762].forEach((ly) => {
      g.beginPath();
      g.moveTo(0, ly);
      g.lineTo(track.width, ly);
      g.stroke();
    });
    g.setLineDash([]);

    const p = parkingStatus(vehicle, track);
    track.bays.forEach((b, idx) => {
      const mBay = model.bays[idx];
      const ready = p.index === idx && p.ready;
      const tagged = mBay && (selectedIds.includes(mBay.id) || orderedIds.includes(mBay.id));
      g.fillStyle = ready ? 'rgba(6, 95, 70, 0.92)' : tagged ? 'rgba(49, 46, 129, 0.9)' : 'rgba(13, 35, 58, 0.92)';
      g.strokeStyle = ready ? '#34d399' : '#fde68a';
      g.lineWidth = ready ? 6 : 3;
      g.fillRect(b.x, b.minY, b.width, b.maxY - b.minY);
      g.strokeRect(b.x, b.minY, b.width, b.maxY - b.minY);

      g.fillStyle = ready ? '#10b981' : '#4f46e5';
      g.beginPath();
      g.roundRect(b.centerX - 24, b.minY + 14, 48, 42, 10);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = '900 22px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText(mBay ? mBay.badge : String(idx + 1), b.centerX, b.minY + 42);
      g.font = '700 13px system-ui, sans-serif';
      g.fillStyle = '#e0f2fe';
      g.fillText(String(mBay ? mBay.label : '').slice(0, 18), b.centerX, b.minY + 86);
    });

    // Moving traffic cars
    const npcColors = ['#fbbf24', '#f472b6', '#2dd4bf', '#a78bfa', '#a3e635'];
    movingCars.forEach((npc, idx) => {
      g.save();
      g.translate(npc.x, npc.y);
      g.rotate((npc.direction > 0 ? 90 : -90) * Math.PI / 180);
      g.fillStyle = npcColors[idx % npcColors.length];
      g.beginPath();
      g.roundRect(-25, -41, 50, 82, 12);
      g.fill();
      g.fillStyle = '#1e3a5f';
      g.fillRect(-17, -24, 34, 16);
      g.restore();
    });

    // Player cyan star car
    g.save();
    g.translate(vehicle.x, vehicle.y);
    g.rotate(vehicle.heading * Math.PI / 180);
    g.fillStyle = submitted ? '#34d399' : '#38bdf8';
    g.strokeStyle = '#e0f2fe';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(-25, -41, 50, 82, 13);
    g.fill();
    g.stroke();
    g.fillStyle = '#0f3a60';
    g.fillRect(-17, -22, 34, 16);
    g.fillStyle = '#fef08a';
    g.fillRect(-16, -37, 32, 6);
    g.restore();

    g.restore();
    refreshHud();
  });
}
`;
}

function buildWebComponentEntry(itemType: StudyItemType): string {
  return `import stylesCss from './styles.css';
import {
  TRACK_HEIGHT,
  assistedRoute,
  buildParkingModel,
  buildTrack,
  createTraffic,
  driveAssisted,
  hitTraffic,
  parkingStatus,
  startingCar,
  stepDriving,
  stepTraffic,
} from './helpers.js';

// Web Framework: Web Components (Custom Elements + Shadow DOM)
// Supported Study Item Type: ${itemType}

export default class StudyGameElement extends HTMLElement {
  connectedCallback() {
    const { item, submit } = this.ctx;
    const model = buildParkingModel(item);
    const track = buildTrack(model.bays.length);
    const shadow = this.attachShadow({ mode: 'open' });

    let vehicle = startingCar(track);
    let movingCars = createTraffic(track);
    let waypoints = [];
    let paused = false;
    let submitted = false;
    let flipped = false;
    let stepIdx = 0;
    let pairsMap = {};
    let coordPairs = [];
    let selectedIds = [];
    let orderedIds = [];
    let inputValues = model.blanks.map(() => '');
    let rafId = 0;
    let prevTime = 0;
    const heldKeys = new Set();
    const pointerCmds = new Map();
    const cmdState = { forward: false, reverse: false, left: false, right: false, brake: false };
    const keyMap = {
      arrowup: 'forward', w: 'forward',
      arrowdown: 'reverse', s: 'reverse',
      arrowleft: 'left', a: 'left',
      arrowright: 'right', d: 'right',
      ' ': 'brake', b: 'brake',
    };

    shadow.innerHTML = \`
      <style>:host{display:block;width:100%;height:100%;}\${stylesCss}</style>
      <main class="sv-park-shell">
        <div class="sv-park-viewport" tabindex="0">
          <div class="sv-park-lot">
            <div class="sv-park-bays"></div>
            <div class="sv-park-divider"></div>
            <div class="sv-park-lane sv-park-lane--1"></div>
            <div class="sv-park-lane sv-park-lane--2"></div>
            <div class="sv-park-lane sv-park-lane--3"></div>
            <div class="sv-park-lane sv-park-lane--4"></div>
            <div class="sv-park-lane sv-park-lane--5"></div>
            <div class="sv-park-start">START</div>
            <div class="sv-park-traffic"></div>
            <div class="sv-park-car">
              <span class="sv-park-wheel sv-park-wheel-tl"></span>
              <span class="sv-park-wheel sv-park-wheel-tr"></span>
              <span class="sv-park-wheel sv-park-wheel-bl"></span>
              <span class="sv-park-wheel sv-park-wheel-br"></span>
              <span class="sv-park-car-body">
                <span class="sv-park-car-hood"></span>
                <span class="sv-park-car-windshield"></span>
                <span class="sv-park-car-roof">★</span>
                <span class="sv-park-car-rear"></span>
              </span>
            </div>
          </div>
        </div>
        <header class="sv-park-hud">
          <div class="sv-park-brand">
            <span class="sv-park-mark">P</span>
            <div class="sv-park-brand-text">
              <h1 class="sv-park-title">CAR PARKING</h1>
              <div class="sv-park-sub" id="mode-label"></div>
            </div>
          </div>
          <div class="sv-park-instruments">
            <div class="sv-park-stat"><span>SPD</span><strong id="speed">0</strong></div>
            <div class="sv-park-stat sv-park-stat--state"><span>STATE</span><strong id="state">READY</strong></div>
          </div>
          <button type="button" class="sv-park-info-btn" id="info">i</button>
        </header>
        <div class="sv-park-prompt-bar">
          <div class="sv-park-prompt-text" id="prompt"></div>
          <div class="sv-park-inline-inputs" id="inputs"></div>
        </div>
        <div class="sv-park-toast" id="toast">Steer into a numbered bay and press PARK.</div>
        <div class="sv-park-controls">
          <div class="sv-park-dpad">
            <button type="button" class="sv-park-dir up" data-cmd="forward">↑</button>
            <button type="button" class="sv-park-dir left" data-cmd="left">←</button>
            <button type="button" class="sv-park-dir brake" data-cmd="brake">■</button>
            <button type="button" class="sv-park-dir right" data-cmd="right">→</button>
            <button type="button" class="sv-park-dir down" data-cmd="reverse">↓</button>
          </div>
          <div class="sv-park-actions">
            <button type="button" class="sv-park-submit-btn" id="park" disabled>P PARK</button>
            <button type="button" class="sv-park-reset-btn" id="reset">↺ Reset</button>
          </div>
        </div>
        <div class="sv-park-modal-backdrop is-hidden" id="modal">
          <section class="sv-park-modal" role="dialog" aria-modal="true">
            <header class="sv-park-modal-head">
              <h2>Question &amp; Bays</h2>
              <button type="button" class="sv-park-modal-close" id="close">×</button>
            </header>
            <div class="sv-park-modal-body">
              <p class="sv-park-modal-q" id="mq"></p>
              <ul class="sv-park-modal-list" id="mlist"></ul>
            </div>
            <div class="sv-park-modal-foot">
              <button type="button" class="sv-park-modal-resume" id="resume">Back to Driving</button>
            </div>
          </section>
        </div>
      </main>
    \`;

    const viewport = shadow.querySelector('.sv-park-viewport');
    const lotEl = shadow.querySelector('.sv-park-lot');
    const baysEl = shadow.querySelector('.sv-park-bays');
    const trafficEl = shadow.querySelector('.sv-park-traffic');
    const carEl = shadow.querySelector('.sv-park-car');
    const parkBtn = shadow.getElementById('park');
    const resetBtn = shadow.getElementById('reset');
    const promptEl = shadow.getElementById('prompt');
    const inputsEl = shadow.getElementById('inputs');
    const toastEl = shadow.getElementById('toast');
    const modal = shadow.getElementById('modal');
    shadow.getElementById('mode-label').textContent = model.modeLabel;
    lotEl.style.width = track.width + 'px';
    lotEl.style.height = track.height + 'px';

    const bayButtons = model.bays.map((b, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-park-bay';
      btn.innerHTML = '<span class="sv-park-bay-badge"></span><span class="sv-park-bay-caption"></span>';
      btn.children[0].textContent = b.badge;
      btn.children[1].textContent = b.label;
      btn.addEventListener('click', () => {
        if (!submitted && !paused) waypoints = assistedRoute(vehicle, track, idx);
      });
      return btn;
    });
    baysEl.replaceChildren(...bayButtons);

    const npcNodes = movingCars.map((_n, idx) => {
      const n = document.createElement('div');
      n.className = 'sv-park-npc sv-park-npc--' + ((idx % 5) + 1);
      n.innerHTML = '<span class="sv-park-npc-body"></span>';
      return n;
    });
    trafficEl.replaceChildren(...npcNodes);

    const updatePrompt = () => {
      if (model.actionMode === 'flashcard') promptEl.textContent = flipped ? 'BACK: ' + model.backText : 'FRONT: ' + model.heading;
      else if (model.actionMode === 'pair_left' || model.actionMode === 'pair_coords') {
        const s = model.steps[stepIdx];
        promptEl.textContent = s ? 'Step ' + (stepIdx + 1) + '/' + model.steps.length + ': ' + s.label : model.heading;
      } else promptEl.textContent = model.heading;

      inputsEl.innerHTML = '';
      model.blanks.forEach((b, i) => {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'sv-park-input';
        inp.placeholder = b.placeholder || 'Type answer...';
        inp.value = inputValues[i] || '';
        inp.addEventListener('input', (e) => { inputValues[i] = e.target.value; });
        inputsEl.appendChild(inp);
      });
      if (model.actionMode === 'multi' && selectedIds.length > 0) {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'sv-park-action-chip';
        go.textContent = 'Submit (' + selectedIds.length + ')';
        go.addEventListener('click', () => { submitted = true; submit({ kind: 'multiple_select', choiceIds: selectedIds }); });
        inputsEl.appendChild(go);
      }
    };

    const positionCamera = () => {
      if (!(viewport instanceof Element)) return;
      const w = viewport.clientWidth;
      const h = viewport.clientHeight;
      if (!w || !h) return;
      const scale = Math.max(w / track.width, h / TRACK_HEIGHT);
      const ww = track.width * scale;
      const wh = TRACK_HEIGHT * scale;
      const ox = ww <= w ? (w - ww) / 2 : Math.max(w - ww, Math.min(0, w / 2 - vehicle.x * scale));
      const oy = wh <= h ? (h - wh) / 2 : Math.max(h - wh, Math.min(0, h / 2 - vehicle.y * scale));
      lotEl.style.transform = 'translate3d(' + ox.toFixed(1) + 'px,' + oy.toFixed(1) + 'px,0) scale(' + scale.toFixed(4) + ')';
    };

    const renderWorld = () => {
      carEl.style.left = (vehicle.x / track.width) * 100 + '%';
      carEl.style.top = (vehicle.y / TRACK_HEIGHT) * 100 + '%';
      carEl.style.transform = 'translate(-50%,-50%) rotate(' + vehicle.heading.toFixed(1) + 'deg)';
      carEl.classList.toggle('is-parked', submitted);
      movingCars.forEach((npc, idx) => {
        const n = npcNodes[idx];
        if (!n) return;
        n.style.left = (npc.x / track.width) * 100 + '%';
        n.style.top = (npc.y / TRACK_HEIGHT) * 100 + '%';
        n.style.transform = 'translate(-50%,-50%) rotate(' + (npc.direction > 0 ? 90 : -90) + 'deg)';
      });
      positionCamera();
      const p = parkingStatus(vehicle, track);
      shadow.getElementById('speed').textContent = String(Math.min(60, Math.round(Math.abs(vehicle.speed) * 60 / 190)));
      shadow.getElementById('state').textContent = submitted ? 'PARKED' : p.ready ? 'PARK READY' : 'DRIVING';
      parkBtn.disabled = submitted || paused || !p.ready;
      bayButtons.forEach((btn, idx) => {
        btn.classList.toggle('is-ready', p.index === idx && p.ready);
        btn.classList.toggle('is-near', p.index === idx && !p.ready);
      });
    };

    const handlePark = () => {
      if (submitted || paused) return;
      const p = parkingStatus(vehicle, track);
      if (!p.ready) { toastEl.textContent = p.reason; return; }
      const bay = model.bays[p.index];
      if (!bay) return;
      if (model.actionMode === 'single') { submitted = true; submit({ kind: 'single_choice', choiceId: bay.id }); }
      else if (model.actionMode === 'multi') {
        selectedIds = selectedIds.includes(bay.id) ? selectedIds.filter((x) => x !== bay.id) : selectedIds.concat([bay.id]);
        updatePrompt();
      } else if (model.actionMode === 'flashcard') {
        if (bay.id === '__flip__') { flipped = !flipped; updatePrompt(); toastEl.textContent = 'Card flipped!'; }
        else { submitted = true; submit({ kind: 'flashcard', reviewed: true }); }
      } else if (model.actionMode === 'input_numeric') {
        if (bay.id === '__clear__') { inputValues = ['']; updatePrompt(); }
        else { submitted = true; submit({ kind: 'numeric', rawValue: String(inputValues[0] || '') }); }
      } else if (model.actionMode === 'input_blanks') {
        if (bay.id === '__info__') openModal();
        else { submitted = true; submit({ kind: 'exact_text', answers: inputValues.slice() }); }
      } else if (model.actionMode === 'order') {
        orderedIds = orderedIds.includes(bay.id) ? orderedIds.filter((x) => x !== bay.id) : orderedIds.concat([bay.id]);
        if (orderedIds.length === model.bays.length) { submitted = true; submit({ kind: 'sequence_order', order: orderedIds }); }
      } else if (model.actionMode === 'pair_left') {
        const st = model.steps[stepIdx];
        if (!st) return;
        pairsMap[st.id] = bay.id;
        stepIdx += 1;
        if (stepIdx >= model.steps.length) { submitted = true; submit({ kind: 'matching_pairs', pairs: Object.entries(pairsMap).map(([left, right]) => ({ left, right })) }); }
        else { vehicle = startingCar(track); waypoints = []; updatePrompt(); }
      } else if (model.actionMode === 'pair_coords') {
        const st = model.steps[stepIdx];
        if (!st) return;
        coordPairs.push({ y: st.numVal, x: bay.numVal });
        stepIdx += 1;
        if (stepIdx >= model.steps.length) { submitted = true; submit({ kind: 'coordinate_pairs', pairs: coordPairs }); }
        else { vehicle = startingCar(track); waypoints = []; updatePrompt(); }
      }
    };

    const openModal = () => {
      paused = true;
      shadow.getElementById('mq').textContent = model.heading;
      shadow.getElementById('mlist').replaceChildren(...model.bays.map((b, idx) => {
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sv-park-modal-item';
        btn.innerHTML = '<span class="sv-park-modal-num"></span><span></span>';
        btn.children[0].textContent = b.badge;
        btn.children[1].textContent = b.label;
        btn.addEventListener('click', () => { paused = false; modal.classList.add('is-hidden'); waypoints = assistedRoute(vehicle, track, idx); });
        li.appendChild(btn);
        return li;
      }));
      modal.classList.remove('is-hidden');
    };

    shadow.getElementById('info').addEventListener('click', openModal);
    shadow.getElementById('close').addEventListener('click', () => { paused = false; modal.classList.add('is-hidden'); });
    shadow.getElementById('resume').addEventListener('click', () => { paused = false; modal.classList.add('is-hidden'); });
    parkBtn.addEventListener('click', handlePark);
    resetBtn.addEventListener('click', () => { vehicle = startingCar(track); waypoints = []; });

    shadow.querySelectorAll('.sv-park-dir').forEach((btn) => {
      const cmd = btn.getAttribute('data-cmd');
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        pointerCmds.set(e.pointerId, cmd);
        cmdState[cmd] = true;
        waypoints = [];
      });
      const rel = (e) => {
        if (!pointerCmds.has(e.pointerId)) return;
        pointerCmds.delete(e.pointerId);
        cmdState[cmd] = Array.from(pointerCmds.values()).includes(cmd);
      };
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
    });

    this._onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'i' && !e.repeat) { openModal(); return; }
      if (paused || submitted) return;
      if (keyMap[k]) {
        e.preventDefault();
        heldKeys.add(k);
        cmdState[keyMap[k]] = true;
        waypoints = [];
      } else if (k === 'p' && !e.repeat) handlePark();
      else if (k === 'r' && !e.repeat) { vehicle = startingCar(track); waypoints = []; }
    };
    this._onKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (heldKeys.delete(k) && keyMap[k]) {
        const cmd = keyMap[k];
        cmdState[cmd] = Array.from(heldKeys).some((x) => keyMap[x] === cmd) || Array.from(pointerCmds.values()).includes(cmd);
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    if (typeof ResizeObserver === 'function' && viewport instanceof Element) {
      this._ro = new ResizeObserver(positionCamera);
      this._ro.observe(viewport);
    }

    const tick = (now) => {
      if (!this.isConnected) return;
      if (!paused && !submitted) {
        const dt = Math.min(0.05, prevTime ? (now - prevTime) / 1000 : 0.016);
        prevTime = now;
        movingCars = stepTraffic(movingCars, dt, track);
        if (waypoints.length) {
          const res = driveAssisted(vehicle, waypoints, dt);
          vehicle = res.car;
          waypoints = res.waypoints;
        } else {
          vehicle = stepDriving(vehicle, cmdState, dt, track);
        }
        if (hitTraffic(vehicle, movingCars)) {
          vehicle = startingCar(track);
          waypoints = [];
          toastEl.textContent = 'Traffic collision! Returned to START.';
        }
        renderWorld();
      } else {
        prevTime = now;
      }
      this._rafId = requestAnimationFrame(tick);
    };

    updatePrompt();
    renderWorld();
    this._rafId = requestAnimationFrame(tick);
  }

  disconnectedCallback() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    if (this._ro) this._ro.disconnect();
    if (this._onKeyDown) window.removeEventListener('keydown', this._onKeyDown);
    if (this._onKeyUp) window.removeEventListener('keyup', this._onKeyUp);
  }
}
`;
}

export function buildCarParkingMultiFileEntry(
  framework: GameFrameworkId,
  itemType: StudyItemType
): string {
  if (framework === 'react') return buildReactEntry(itemType);
  if (framework === 'canvas2d') return buildCanvas2DEntry(itemType);
  if (framework === 'web_components') return buildWebComponentEntry(itemType);
  return buildVanillaEntry(itemType);
}

/**
 * Self-contained single-file Car Parking starter for legacy single-file APIs (frameworkCompiler.ts).
 */
export function buildCarParkingSingleFileCode(
  framework: GameFrameworkId,
  itemType: StudyItemType
): string {
  const inlineHelpers = buildCarParkingHelpersJs(itemType)
    .replace(/^import config from '\.\/config\.json';\s*/m, `const config = ${buildCarParkingConfigJson(itemType)};\n`)
    .replace(/^export /gm, '');

  const stylesString = JSON.stringify(buildCarParkingStylesCss());
  const rawEntry = buildCarParkingMultiFileEntry(framework, itemType)
    .replace(/^import\s+stylesCss\s+from\s+'\.\/styles\.css';\s*/m, `const stylesCss = ${stylesString};\n`)
    .replace(/^import\s+'\.\/styles\.css';\s*/m, '')
    .replace(/^import\s+[\s\S]*?from\s+'\.\/helpers\.js';\s*/m, `${inlineHelpers}\n`)
    .replace(/^import\s+React\s*,?\s*\{[^}]*\}\s+from\s+'react';\s*/m, '');

  if (framework === 'vanilla' || framework === 'canvas2d') {
    return `${rawEntry}\nif (typeof document !== 'undefined') {\n  const st = document.createElement('style');\n  st.textContent = ${stylesString};\n  document.head.appendChild(st);\n}\n`;
  }
  if (framework === 'react') {
    return `${rawEntry}\nif (typeof document !== 'undefined') {\n  const st = document.createElement('style');\n  st.textContent = ${stylesString};\n  document.head.appendChild(st);\n}\n`;
  }
  return rawEntry;
}
