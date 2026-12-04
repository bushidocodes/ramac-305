import type { Address } from "./address";
import type { ArmPose } from "./access";

export const POSE_NAMES = [
  "establish",
  "quarter",
  "stack",
  "gap",
  "work",
  "workB",
  "pullback",
  "payoff",
] as const;

export type PoseName = (typeof POSE_NAMES)[number];

export interface CameraBlend {
  from: PoseName;
  to: PoseName;
  /** 0 at `from`, 1 at `to`, already smoothstepped. */
  u: number;
}

export interface ChartBar {
  label: string;
  seekMs: number;
  waitMs: number;
  readMs: number;
}

export interface ViewState {
  spin: number;
  arm: ArmPose;
  /** 0 closed, 1 open. */
  door: number;
  /** Null lets the visitor orbit the model. */
  camera: CameraBlend | null;
  highlightDisk: number | null;
  address: Address;
  title: { kicker: string; headline: string; sub: string; opacity: number } | null;
  caption: string | null;
  endCard: boolean;
  showPanel: boolean;
  finale: boolean;
  phaseLine: string;
  partLabel: string;
  armMs: number | null;
  waitMs: number | null;
  readMs: number | null;
  totalMs: number | null;
  bars: ChartBar[];
  diskTotalMs: number;
  tapeTotalMs: number;
  showControls: boolean;
}
