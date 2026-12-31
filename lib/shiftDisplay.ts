import { DaySchedule, ShiftCode } from "@/types/schedule";

export const REST_RAW = new Set(["전", "X", "휴", "休", "주", "연", "오프", "이", "생", "유급주휴", "휴무", "휴일휴무"]);
/** 화면에는 休로 표시하지만 근무 일수·식권 집계에 필요해 저장값은 그대로 두는 코드 */
const REST_DISPLAY_ONLY = new Set(["유급조합"]);
export const WORK_SHIFTS = new Set(["C", "A", "당"]);

/** Display label with time range for boarding-team SKD codes */
export const SHIFT_TIME_LABELS: Record<string, string> = {
  B7: "B7(11:00~20:00)",
  A5: "A5(05:40~14:40)",
  A53: "A53(05:30~14:00)",
  A63: "A63(06:00~14:30)",
  P: "P(13:00~21:30)",
  "P#": "P#(13:00~22:00)",
  PE09: "PE09(14:30~23:00)",
  L: "L(07:30~19:30)",
  L707: "L707(07:30~19:30)",
  PD07: "PD07(13:00~22:00)",
  PD05: "PD05(13:00~21:30)",
  A613: "A613(06:30~15:00)",
  A603: "A603(06:00~14:30)",
  A614: "A614(06:30~15:30)",
  D: "D(05~11:30)",
  P6: "P6(13:30~22:30)",
};

/**
 * 탑승수속(김현숙) 전용 시간 — 운항(박종규) 코드와 겹치는 것.
 * A는 박종규 A근무와 같은 글자라 탑승 일정에서만 시간을 붙인다.
 */
export const BOARDING_ONLY_TIME_LABELS: Record<string, string> = {
  A: "A(06:30~15:00)",
};

/** 탑승 일정용 시간 표기 (없으면 undefined) */
export function boardingTimeLabel(shift: ShiftCode): string | undefined {
  return BOARDING_ONLY_TIME_LABELS[shift] ?? SHIFT_TIME_LABELS[shift];
}

/** 탑승 일정 표기 — 休 / B7(11:00~20:00) / A(06:30~15:00) */
export function formatBoardingShiftDisplay(shift: ShiftCode): string {
  if (isRestShift(shift)) return "休";
  return boardingTimeLabel(shift) ?? shift;
}

/** 탑승 SKD 범례 순서 */
export const BOARDING_LEGEND_CODES: ShiftCode[] = [
  "A53", "D", "A5", "A63", "A", "A603", "A613", "A614", "L", "L707", "B7", "P", "P#", "PD05", "PD07", "P6", "PE09",
];

export const SHIFT_OPTIONS: ShiftCode[] = [
  "C", "A", "당", "休",
  "B7", "A5", "A53", "A63", "A603", "A613", "A614", "P", "P#", "PD05", "PD07", "PE09", "L", "L707", "D", "P6", "P7",
  "연", "N", "교육", "노조", "유급조합",
];

export function normalizeShift(raw: string | null | undefined): ShiftCode {
  if (!raw) return "休";
  const s = String(raw).trim();
  if (REST_RAW.has(s)) return "休";
  return s as ShiftCode;
}

/** 탑승 전용 코드 (A는 운항과 겹쳐 제외 — 탑승 월 판단에 쓰지 않음) */
export const BOARDING_SHIFTS = new Set(["B7", "A5", "A53", "A63", "P", "P#", "PE09", "L", "L707", "PD05", "PD07", "A603", "A613", "A614", "D", "P6", "P7", "교육"]);
export const BOARDING_SHIFT_OPTIONS: ShiftCode[] = [
  "A53", "D", "A5", "A63", "A", "A603", "A613", "A614", "L", "L707", "B7", "P", "P#", "PD05", "PD07", "P6", "P7", "PE09", "休", "교육", "파견",
];
export const BOARDING_TARGET = "김현숙";

/** 탑승수속 월간 스케줄 여부 (B7/A5/P/D/P6 포함 시) */
export function isBoardingSchedule(days: DaySchedule[]): boolean {
  return days.some((d) => BOARDING_SHIFTS.has(d.myShift));
}

/** 셀 하단 탑승 레이아웃 — 休는 탑승 월에만 하단, 박종규(운항)는 상단 */
export function isBoardingDayLayout(days: DaySchedule[], shift: ShiftCode): boolean {
  if (!isBoardingSchedule(days)) return false;
  if (BOARDING_SHIFTS.has(shift)) return true;
  // 탑승 월의 A는 탑승 A(06:30~15:00)
  return shift === "休" || shift === "A";
}

/** @deprecated use isBoardingDayLayout */
export function isBoardingShift(shift: ShiftCode): boolean {
  if (BOARDING_SHIFTS.has(shift)) return true;
  return shift === "休" || REST_RAW.has(shift);
}

export function formatShiftDisplay(shift: ShiftCode): string {
  if (isRestShift(shift)) return "休";
  return SHIFT_TIME_LABELS[shift] ?? shift;
}

export function isRestShift(shift: ShiftCode): boolean {
  return shift === "休" || REST_RAW.has(shift) || REST_DISPLAY_ONLY.has(shift);
}

/**
 * 함께 캘린더 중간 표기 (박종규 × 김현숙)
 * C+P|P6 → 동시出 / C+D → 교대出退
 * 休+P|P6|P7|B7|교육|L → 현숙🚗 / 休+休 → 동시休 / A+A5 → 동시退
 * 休+A5|A|D, 당+A5|A|D → PICK UP / A+A → 동시退 / 당+P → 출근 지원
 * L707은 L, PD05·PD07은 P, A603·A613·A614는 A와 같은 규칙
 */
const PAIR_RULE_BASE: Record<string, string> = {
  L707: "L", PD05: "P", PD07: "P", A603: "A", A613: "A", A614: "A",
};

const HYUNSOOK_DRIVE_BOARDING = new Set(["P", "P6", "P7", "B7", "교육", "L"]);

export function getDualPairLabel(
  opsShift: ShiftCode | null | undefined,
  boardingShift: ShiftCode | null | undefined,
): string | null {
  if (opsShift == null || boardingShift == null) return null;
  const ops = isRestShift(opsShift) ? "休" : String(opsShift);
  const boarding = isRestShift(boardingShift) ? "休" : (PAIR_RULE_BASE[boardingShift] ?? String(boardingShift));

  if (ops === "C" && (boarding === "P" || boarding === "P6")) return "동시出";
  if (ops === "C" && boarding === "D") return "교대出退";
  if (ops === "당" && boarding === "P") return "출근 지원";
  if (ops === "休" && HYUNSOOK_DRIVE_BOARDING.has(boarding)) return "현숙🚗";
  if (ops === "休" && boarding === "休") return "동시休";
  if (ops === "休" && (boarding === "A5" || boarding === "A")) return "PICK UP";
  if (ops === "休" && boarding === "D") return "PICK UP";
  if (ops === "당" && (boarding === "A5" || boarding === "A")) return "PICK UP";
  if (ops === "당" && boarding === "D") return "PICK UP";
  if (ops === "A" && (boarding === "A5" || boarding === "A")) return "동시退";
  return null;
}

export const PAIR_LABEL_PRESETS = ["동시出", "교대出退", "출근 지원", "현숙🚗", "동시休", "PICK UP", "동시退"];

/** 수동 지정(pairLabel)이 있으면 우선, 없으면 자동 규칙 */
export function resolvePairLabel(
  opsDay: { myShift: ShiftCode; pairLabel?: string } | null | undefined,
  boardingDay: { myShift: ShiftCode } | null | undefined,
): string | null {
  if (opsDay && boardingDay && opsDay.pairLabel !== undefined) {
    return opsDay.pairLabel || null;
  }
  return getDualPairLabel(opsDay?.myShift, boardingDay?.myShift);
}

export function shiftClass(shift: ShiftCode): string {
  if (shift === "C") return "shift-C";
  if (shift === "A") return "shift-A";
  if (shift === "당") return "shift-dang";
  if (isRestShift(shift)) return "shift-rest";
  if (shift === "B7") return "shift-b7";
  if (shift === "A5") return "shift-a5";
  if (shift === "P") return "shift-p";
  if (shift === "D") return "shift-d";
  if (shift === "P6") return "shift-p6";
  if (shift === "P7") return "shift-p7";
  if (shift === "A53" || shift === "A63") return "shift-a5";
  if (shift === "P#") return "shift-p";
  if (shift === "PE09") return "shift-p7";
  if (shift === "L" || shift === "L707") return "shift-b7";
  if (shift === "PD05") return "shift-p";
  if (shift === "PD07") return "shift-p7";
  if (shift === "A603" || shift === "A613" || shift === "A614") return "shift-A";
  return "shift-other";
}

export function skdPillClass(shift: string): string {
  if (shift === "C") return "skd-pill-c";
  if (shift === "A") return "skd-pill-a";
  if (shift === "당") return "skd-pill-dang";
  if (isRestShift(shift)) return "skd-pill-rest";
  if (shift === "B7") return "skd-pill-b7";
  if (shift === "A5") return "skd-pill-a5";
  if (shift === "P") return "skd-pill-p";
  if (shift === "D") return "skd-pill-d";
  if (shift === "P6") return "skd-pill-p6";
  if (shift === "P7") return "skd-pill-p7";
  if (shift === "A53" || shift === "A63") return "skd-pill-a5";
  if (shift === "P#") return "skd-pill-p";
  if (shift === "PE09") return "skd-pill-p7";
  if (shift === "L" || shift === "L707") return "skd-pill-b7";
  if (shift === "PD05") return "skd-pill-p";
  if (shift === "PD07") return "skd-pill-p7";
  if (shift === "A603" || shift === "A613" || shift === "A614") return "skd-pill-a";
  return "skd-pill-other";
}

/** 탑승수속 SKD — 셀 하단 표기: B7(11:00~20:00) */
export function skdPillBoardingLabel(day: DaySchedule): string {
  return skdPillBoardingLines(day).join("");
}

/**
 * 합쳐보기 김현숙: 첫째 줄 TYPE+시작~, 둘째 줄 종료)
 * 예) A5(05:40~ / 14:40)
 */
export function skdPillBoardingLines(day: DaySchedule): string[] {
  const leader = day.isLeader ? "👍" : "";
  const timed = boardingTimeLabel(day.myShift);
  if (timed) {
    const tilde = timed.indexOf("~");
    if (tilde >= 0) {
      return [
        `${leader}${timed.slice(0, tilde + 1)}`,
        timed.slice(tilde + 1),
      ];
    }
  }
  return [`${leader}${formatBoardingShiftDisplay(day.myShift)}`];
}

/** 좁은 함께 셀용 — TYPE / 짧은 시간 (잘림 방지) 예) B7 · 11~20 */
export function skdPillBoardingLinesDual(day: DaySchedule): string[] {
  const leader = day.isLeader ? "👍" : "";
  const code = String(day.myShift);
  const timed = boardingTimeLabel(code);
  if (!timed) return [`${leader}${formatBoardingShiftDisplay(code)}`];

  const m = timed.match(/\((\d{1,2})(?::(\d{2}))?~(\d{1,2})(?::(\d{2}))?\)/);
  if (!m) return [`${leader}${code}`];

  const fmt = (h: string, min?: string) => {
    const hh = String(Number(h));
    if (!min || min === "00") return hh;
    return `${hh}:${min}`;
  };
  return [`${leader}${code}`, `${fmt(m[1], m[2])}~${fmt(m[3], m[4])}`];
}

/** 박종규(운항) 근무 시간 — FAMILY 보기용 [표기, 짧은 시간] */
export const OPS_TIME_LABELS: Record<string, { full: string; short: string }> = {
  C: { full: "C(14:00~23:00)", short: "14~23" },
  A: { full: "A(06:30~15:00)", short: "6:30~15" },
  "당": { full: "당(22:00~익일07:00)", short: "22~익일7" },
};

/** FAMILY 보기 운항 — 김현숙처럼 TYPE / 짧은 시간 (이름 없음). 예) C · 14~23 */
export function skdPillOpsLinesFamily(day: DaySchedule): string[] {
  const type = formatShiftDisplay(day.myShift);
  const t = OPS_TIME_LABELS[String(day.myShift)];
  return t ? [type, t.short] : [type];
}

/** 함께 보기 운항 — 박종규와 동일하게 TYPE/이름 한 줄. 리더 👍는 날짜 옆에만 */
export function skdPillOpsLinesDual(day: DaySchedule): string[] {
  const type = formatShiftDisplay(day.myShift);
  if (isRestShift(day.myShift)) return [type];
  const name = (day.sameShiftCoworkers ?? [])[0];
  return name ? [`${type}/${name}`] : [type];
}

/** 상단 첫째 칸 — TYPE만 (C / 당 …). 리더 👍는 날짜 옆에만 */
export function skdPillTypeLabel(day: DaySchedule): string {
  return formatShiftDisplay(day.myShift);
}

/** 상단 다음 칸들 — 같은 근무 이름 (한 칸에 1명) */
export function skdPillCoworkerLines(day: DaySchedule): string[] {
  if (isRestShift(day.myShift)) return [];
  return [...(day.sameShiftCoworkers ?? [])];
}

/**
 * 상단 표시용 줄 (패널/인쇄 호환 문자열)
 * - 리더/비리더 공통: TYPE/이름1 + 추가 이름 (👍는 날짜 옆)
 */
export function skdPillTopLines(day: DaySchedule): string[] {
  const display = formatShiftDisplay(day.myShift);
  const coworkers = skdPillCoworkerLines(day);
  if (day.isLeader) {
    const type = skdPillTypeLabel(day);
    if (coworkers.length === 0) return [type];
    const [first, ...rest] = coworkers;
    return [`${type}/${first}`, ...rest];
  }
  if (isRestShift(day.myShift) || coworkers.length === 0) {
    return [display];
  }
  const [first, ...rest] = coworkers;
  return [`${display}/${first}`, ...rest];
}

/**
 * 검정 하단 줄 (패널/인쇄 호환)
 * - 첫 행 개념: TYPE + 첫 이름, 이후 이름
 */
export function skdPillBottomLines(day: DaySchedule): string[] {
  const rc = day.relatedCoworkers;
  if (!rc || rc.names.length === 0) return [];
  const prefix = rc.label || String(rc.type);
  // A(익일): TYPE 단독 행 + 이름들 / 그 외: TYPE/첫이름
  if (prefix.includes("익일")) {
    return [prefix, ...rc.names];
  }
  const [first, ...rest] = rc.names;
  return [`${prefix}/${first}`, ...rest];
}

/** Main pill (단일 문자열, 인쇄 등 호환) */
export function skdPillLabel(day: DaySchedule): string {
  return skdPillTopLines(day).join("\n");
}

/** 하단 pill 단일 문자열 (호환) */
export function skdPillBottomLabel(day: DaySchedule): string | null {
  const lines = skdPillBottomLines(day);
  return lines.length ? lines.join("\n") : null;
}

/** 일자 숫자 비교용 — JSON/입력에서 문자열이어도 맞춤 */
export function dayDateNum(day: Pick<DaySchedule, "date">): number {
  const d = Number(day.date);
  return Number.isInteger(d) ? d : NaN;
}

export function formatLeaderDateInput(days: DaySchedule[]): string {
  return days
    .filter((d) => d.isLeader)
    .map((d) => dayDateNum(d))
    .filter((d) => d >= 1 && d <= 31)
    .sort((a, b) => a - b)
    .join(",");
}

/** 리더 날짜 입력 파싱 — 예: "1,3,5" / "1일 3일" */
export function parseLeaderDateInput(input: string): number[] {
  const seen = new Set<number>();
  const result: number[] = [];
  for (const part of input.split(/[,，、/.·\s]+/)) {
    const t = part.trim().replace(/일/g, "");
    if (!t) continue;
    const d = Number(t);
    if (!Number.isInteger(d) || d < 1 || d > 31 || seen.has(d)) continue;
    seen.add(d);
    result.push(d);
  }
  return result.sort((a, b) => a - b);
}

/** 입력한 날짜만 리더로 지정. 일정이 있는 날짜는 적용, 없는 날짜는 missing으로 반환 */
export function applyLeaderDates(
  days: DaySchedule[],
  dates: number[],
): { nextDays: DaySchedule[]; applied: number[]; missing: number[] } {
  const byDate = new Map<number, DaySchedule>();
  for (const day of days) {
    const d = dayDateNum(day);
    if (!Number.isInteger(d) || byDate.has(d)) continue;
    byDate.set(d, day);
  }

  const applied: number[] = [];
  const missing: number[] = [];
  for (const date of dates) {
    if (byDate.has(date)) applied.push(date);
    else missing.push(date);
  }

  const leaderIndexes = new Set(
    applied.map((date) => byDate.get(date)!.orderIndex),
  );
  const nextDays = days.map((day) => ({
    ...day,
    isLeader: leaderIndexes.has(day.orderIndex),
  }));
  return { nextDays, applied, missing };
}

/** @deprecated use skdPillBottomLabel */
export function skdPillDangLabel(day: DaySchedule): string | null {
  const rc = day.relatedCoworkers;
  if (!rc || rc.type !== "당" || rc.names.length === 0) return null;
  return skdPillBottomLabel(day);
}

/** @deprecated use skdPillLabel + skdPillDangLabel */
export function skdPillMainLabel(day: DaySchedule): string {
  return skdPillLabel(day);
}

/** @deprecated use skdPillBottomLabel */
export function skdPillNamesLine(day: DaySchedule): string | null {
  return skdPillBottomLabel(day);
}

export function isShiftToken(token: string): boolean {
  if (!token) return false;
  const t = token.trim();
  if (REST_RAW.has(t)) return true;
  if (SHIFT_TIME_LABELS[t]) return true;
  if (/^[A-Z]\d?$/.test(t)) return true;
  if (/^P\d$/.test(t)) return true;
  if (/^(A53|A63|A603|A613|A614|P#|PE09|L707|PD05|PD07)$/.test(t)) return true;
  if (t.startsWith("사고")) return true;
  if (["C", "A", "당", "N", "교육", "사고대", "노교", "X", "전", "휴"].includes(t)) return true;
  return false;
}
