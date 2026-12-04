/**
 * IBM 350 geometry and timing anchors.
 * Numeric claims are justified in docs/HISTORY.md; do not change a
 * figure here without a source and a unit test.
 */

/** Recording platters. Two further dummy disks calm the air and are not addressed. */
export const DATA_DISKS = 50;
export const DUMMY_DISKS = 2;

/** Inches. Noyes & Dickinson, IBM Journal of R&D 1:1; Pugh, Proc. IEEE 2014. */
export const DISK_DIAMETER_IN = 24;
export const DISK_RADIUS_IN = DISK_DIAMETER_IN / 2;
export const DISK_THICKNESS_IN = 0.1;
/** Clearance between disks. Pitch is thickness + gap = 0.4 in. */
export const DISK_GAP_IN = 0.3;
export const DISK_PITCH_IN = DISK_THICKNESS_IN + DISK_GAP_IN;

export const TRACKS_PER_DISK = 100;
export const RECORDS_PER_TRACK = 10;
export const RECORDS_PER_SIDE = 5;
export const CHARS_PER_RECORD = 100;
export const CHAR_DATA_BITS = 6;
/** Bits written with each character on the disk: S, X, 0, 1, 2, 4, 8, R. */
export const CHAR_RECORDED_BITS = 8;

export const TOTAL_RECORDS = DATA_DISKS * TRACKS_PER_DISK * RECORDS_PER_TRACK;
export const TOTAL_CHARACTERS = TOTAL_RECORDS * CHARS_PER_RECORD;

/** 20 tracks per inch across the outer five inches. Track 00 is the outermost. */
export const TRACKS_PER_INCH = 20;
export const TRACK_PITCH_IN = 1 / TRACKS_PER_INCH;
/** Centerline of track 00, inset slightly from the rim. */
export const TRACK_00_RADIUS_IN = 11.5;
export const TRACK_SPAN_IN = (TRACKS_PER_DISK - 1) * TRACK_PITCH_IN;

/**
 * Fully withdrawn head radius. The disk rim is at 12 in, so the fork
 * is clear of the platter and the carriage may move vertically
 * (CE manual 227-3534, fail-safe interlock).
 */
export const HOME_RADIUS_IN = 13.05;

export const RPM = 1200;
/** One revolution at 1,200 rpm. */
export const REV_PERIOD_MS = 60_000 / RPM;
export const RAD_PER_SEC = (RPM / 60) * Math.PI * 2;
export const RAD_PER_MS = RAD_PER_SEC / 1000;

/**
 * Record-start pulses are 10 ms apart (five per revolution). The record
 * stop pulse is 10 ms after start, so the 100-character record occupies
 * that whole window, gaps included (CE manual 227-3534).
 */
export const SECTOR_WINDOW_MS = REV_PERIOD_MS / RECORDS_PER_SIDE;

/** Seek instruction when the arm is already on the addressed track. */
export const SAME_TRACK_SEEK_MS = 50;

/**
 * Direct-addressing inventory band in the worked example of the
 * April 1957 Manual of Operation (form 22-6264-1): addresses 20000–39999.
 */
export const INVENTORY_FIRST = 20_000;
export const INVENTORY_LAST = 39_999;
