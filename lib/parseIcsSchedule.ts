import { DaySchedule, ParsedSchedule, ShiftCode } from "@/types/schedule";
import { BOARDING_ONLY_TIME_LABELS, SHIFT_TIME_LABELS } from "@/lib/shiftDisplay";
import { DOW_KO } from "@/lib/monthGrid";

/**
 * 탑승수속(김현숙) 근무표 .ics → ParsedSchedule
 * - 일정 제목/설명에서 근무 코드(B7·A5·A53·A63·A·P·P#·PE09·L·D·P6·P7·교육·파견·휴무) 인식
 * - 코드가 없으면 시작~종료 시각으로 추정 (05:40→A5, 11:00→B7 …)
 * - UTC(Z) 시각은 한국 시간(+9)으로 변환, 종일 일정은 여러 날에 걸쳐도 날짜마다 적용
 * - 일정이 없는 날은 休
 */

interface IcsEvent {
  summary: string;
  description: string;
  /** 한국 날짜·시각 */
  start: { y: number; m: number; d: number; hh: number; mm: number; allDay: boolean };
  /** 종료 시각 (시각 일정) */
  end: IcsEvent["start"] | null;
  /** 종일 일정의 종료일(포함하지 않음) */
  endExclusive: { y: number; m: number; d: number } | null;
}

function unfold(text: string): string[] {
  return text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
}

function unescapeText(s: string): string {
  return s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");
}

function parseDateValue(params: string, value: string): IcsEvent["start"] | null {
  const m = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, ys, ms, ds, hs, mins, , z] = m;
  const allDay = /VALUE=DATE(?!-)/i.test(params) || hs === undefined;
  if (allDay) return { y: +ys, m: +ms, d: +ds, hh: 0, mm: 0, allDay: true };
  if (z) {
    // UTC → KST(+9)
    const t = new Date(Date.UTC(+ys, +ms - 1, +ds, +hs, +mins) + 9 * 3600_000);
    return {
      y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
      hh: t.getUTCHours(), mm: t.getUTCMinutes(), allDay: false,
    };
  }
  // TZID 지정·floating 시각은 현지(한국) 시각으로 간주
  return { y: +ys, m: +ms, d: +ds, hh: +hs, mm: +mins, allDay: false };
}

function parseEvents(text: string): IcsEvent[] {
  const events: IcsEvent[] = [];
  let cur: Partial<IcsEvent> & { endRaw?: IcsEvent["start"] | null } | null = null;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT/i.test(line)) { cur = { summary: "", description: "" }; continue; }
    if (/^END:VEVENT/i.test(line)) {
      if (cur?.start) {
        const end = cur.endRaw;
        events.push({
          summary: cur.summary ?? "",
          description: cur.description ?? "",
          start: cur.start,
          end: end ?? null,
          endExclusive: cur.start.allDay && end?.allDay ? { y: end.y, m: end.m, d: end.d } : null,
        });
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const head = line.slice(0, idx);
    const value = line.slice(idx + 1);
    const [name, ...paramParts] = head.split(";");
    const params = paramParts.join(";");
    switch (name.toUpperCase()) {
      case "SUMMARY": cur.summary = unescapeText(value); break;
      case "DESCRIPTION": cur.description = unescapeText(value); break;
      case "DTSTART": cur.start = parseDateValue(params, value) ?? undefined; break;
      case "DTEND": cur.endRaw = parseDateValue(params, value); break;
    }
  }
  return events;
}

const CODE_PATTERNS: Array<[RegExp, ShiftCode]> = [
  [/(?<![A-Za-z0-9])B7(?![A-Za-z0-9])/i, "B7"],
  [/(?<![A-Za-z0-9])A53(?![A-Za-z0-9])/i, "A53"],
  [/(?<![A-Za-z0-9])A63(?![A-Za-z0-9])/i, "A63"],
  [/(?<![A-Za-z0-9])A5(?![A-Za-z0-9])/i, "A5"],
  [/(?<![A-Za-z0-9])PE09(?![A-Za-z0-9])/i, "PE09"],
  [/(?<![A-Za-z0-9])L707(?![A-Za-z0-9])/i, "L707"],
  [/(?<![A-Za-z0-9])PD07(?![A-Za-z0-9])/i, "PD07"],
  [/(?<![A-Za-z0-9])PD05(?![A-Za-z0-9])/i, "PD05"],
  [/(?<![A-Za-z0-9])A613(?![A-Za-z0-9])/i, "A613"],
  [/(?<![A-Za-z0-9])A603(?![A-Za-z0-9])/i, "A603"],
  [/(?<![A-Za-z0-9])A614(?![A-Za-z0-9])/i, "A614"],
  [/(?<![A-Za-z0-9])P#/, "P#"],
  [/(?<![A-Za-z0-9])P6(?![A-Za-z0-9])/i, "P6"],
  [/(?<![A-Za-z0-9])P7(?![A-Za-z0-9])/i, "P7"],
  [/(?<![A-Za-z0-9])P(?![A-Za-z0-9])/, "P"],
  [/(?<![A-Za-z0-9])D(?![A-Za-z0-9])/, "D"],
  [/(?<![A-Za-z0-9])L(?![A-Za-z0-9])/, "L"],
  [/(?<![A-Za-z0-9])A(?![A-Za-z0-9])/, "A"],
  [/교육/, "교육"],
  [/파견/, "파견"],
];

const REST_PATTERN = /휴무|휴일|휴가|오프|연차|월차|주휴|休|(?<![A-Za-z])off(?![A-Za-z])|(?:^|\s)(?:주|연|휴|이|생)(?:\s|$)/i;

function codeFromText(text: string): ShiftCode | null {
  const t = text;
  for (const [re, code] of CODE_PATTERNS) if (re.test(t)) return code;
  if (REST_PATTERN.test(t.trim())) return "休";
  return null;
}

/** "B7(11:00~20:00)" → [시작, 종료, 코드] */
const TIME_CODES: Array<{ start: string; end: string; code: ShiftCode }> = (() => {
  const list: Array<{ start: string; end: string; code: ShiftCode }> = [];
  const labels = { ...SHIFT_TIME_LABELS, ...BOARDING_ONLY_TIME_LABELS };
  for (const [code, label] of Object.entries(labels)) {
    const m = label.match(/\((\d{1,2})(?::(\d{2}))?~(\d{1,2})(?::(\d{2}))?\)/);
    if (m) list.push({ start: `${Number(m[1])}:${m[2] ?? "00"}`, end: `${Number(m[3])}:${m[4] ?? "00"}`, code });
  }
  return list;
})();

function eventCode(ev: IcsEvent): ShiftCode | null {
  const byText = codeFromText(ev.summary) ?? codeFromText(ev.description);
  if (byText) return byText;
  if (!ev.start.allDay) {
    const start = `${ev.start.hh}:${String(ev.start.mm).padStart(2, "0")}`;
    const end = ev.end ? `${ev.end.hh}:${String(ev.end.mm).padStart(2, "0")}` : null;
    // 같은 시작(P·P# 13:00)은 종료 시각으로 구분
    const exact = end ? TIME_CODES.find((t) => t.start === start && t.end === end) : undefined;
    return (exact ?? TIME_CODES.find((t) => t.start === start))?.code ?? null;
  }
  return null;
}

/** 종일 일정이 걸친 날짜들 (endExclusive 미포함) */
function eventDates(ev: IcsEvent): Array<{ y: number; m: number; d: number }> {
  const { y, m, d } = ev.start;
  if (!ev.endExclusive) return [{ y, m, d }];
  const out: Array<{ y: number; m: number; d: number }> = [];
  const cur = new Date(Date.UTC(y, m - 1, d));
  const end = Date.UTC(ev.endExclusive.y, ev.endExclusive.m - 1, ev.endExclusive.d);
  while (cur.getTime() < end && out.length < 62) {
    out.push({ y: cur.getUTCFullYear(), m: cur.getUTCMonth() + 1, d: cur.getUTCDate() });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out.length ? out : [{ y, m, d }];
}

export interface IcsParseResult {
  schedule: ParsedSchedule;
  /** 선택한 달에 일정이 없어 다른 달로 바꾼 경우 true */
  monthChanged: boolean;
  matchedDays: number;
}

export function isIcsFileName(name: string, mime?: string): boolean {
  return /\.(ics|ical|ifb|icalendar)$/i.test(name) || /text\/calendar/i.test(mime ?? "");
}

export function parseIcsSchedule(
  text: string,
  targetName: string,
  year: number,
  month: number,
): IcsParseResult {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("올바른 ICS(캘린더) 파일이 아닙니다.");
  let events = parseEvents(text);
  if (events.length === 0) throw new Error("ICS 파일에 일정(VEVENT)이 없습니다.");

  // 여러 사람 일정이 섞여 있으면 다른 사람 이름으로 시작하는 일정(예: "박종규 C근무")은 제외
  events = events.filter((e) => {
    const lead = e.summary.replace(/👍/gu, "").trim().match(/^([가-힣]{2,4})\s/);
    if (!lead || lead[1] === targetName) return true;
    // "연차 D" 처럼 근무 단어로 시작하면 이름이 아님
    return /^(교육|파견|휴무|휴일|휴가|오프|연차|월차|주휴|근무|출근)/.test(lead[1]);
  });

  // 날짜별 코드 (근무 코드가 휴무보다 우선)
  const byKey = new Map<string, ShiftCode>();
  for (const ev of events) {
    const code = eventCode(ev);
    if (!code) continue;
    for (const { y, m, d } of eventDates(ev)) {
      const key = `${y}-${m}-${d}`;
      const prev = byKey.get(key);
      if (!prev || prev === "休") byKey.set(key, code);
    }
  }
  if (byKey.size === 0) {
    throw new Error("ICS 일정에서 근무 코드(B7/A5/P/D/P6/교육/휴무)를 찾지 못했습니다.");
  }

  // 선택한 달에 없으면 일정이 가장 많은 달로
  const countByMonth = new Map<string, number>();
  for (const key of byKey.keys()) {
    const [y, m] = key.split("-");
    const mk = `${y}-${m}`;
    countByMonth.set(mk, (countByMonth.get(mk) ?? 0) + 1);
  }
  let useYear = year;
  let useMonth = month;
  let monthChanged = false;
  if (!countByMonth.has(`${year}-${month}`)) {
    const [best] = [...countByMonth.entries()].sort((a, b) => b[1] - a[1]);
    [useYear, useMonth] = best[0].split("-").map(Number);
    monthChanged = true;
  }

  const dim = new Date(useYear, useMonth, 0).getDate();
  const days: DaySchedule[] = [];
  let matchedDays = 0;
  for (let date = 1; date <= dim; date++) {
    const code = byKey.get(`${useYear}-${useMonth}-${date}`);
    if (code) matchedDays++;
    days.push({
      orderIndex: date - 1,
      date,
      dayOfWeek: DOW_KO[new Date(useYear, useMonth - 1, date).getDay()],
      myShift: code ?? "休",
      isLeader: false,
      sameShiftCoworkers: [],
      relatedCoworkers: null,
      allWorkers: [],
    });
  }

  return {
    schedule: { targetName, year: useYear, month: useMonth, days },
    monthChanged,
    matchedDays,
  };
}
