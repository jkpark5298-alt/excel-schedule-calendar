import { DaySchedule, ParsedSchedule } from "@/types/schedule";
import { BOARDING_TARGET, SHIFT_TIME_LABELS, boardingTimeLabel, formatShiftDisplay, isRestShift, resolvePairLabel } from "@/lib/shiftDisplay";

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function escapeIcsText(s: string) {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

function shiftLabel(day: DaySchedule, targetName?: string) {
  const timed = targetName === BOARDING_TARGET ? boardingTimeLabel(day.myShift) : SHIFT_TIME_LABELS[day.myShift];
  if (timed) return timed;
  if (day.myShift === "C") return "C근무";
  if (day.myShift === "A") return "A근무";
  if (day.myShift === "당") return "당근무";
  if (isRestShift(day.myShift)) return "休(휴무)";
  return String(day.myShift || "근무");
}

function utcStamp(d = new Date()): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function validDays(schedule: ParsedSchedule, includeRest: boolean): DaySchedule[] {
  const dim = new Date(schedule.year, schedule.month, 0).getDate();
  return (schedule.days ?? []).filter((d) => {
    const date = Number(d.date);
    if (!Number.isInteger(date) || date < 1 || date > dim) return false;
    if (!includeRest && isRestShift(d.myShift)) return false;
    return true;
  });
}

/**
 * @param pairLabel 함께 표기(PICK UP·동시退 …). 있으면 제목을 "박종규 休/PICK UP" 꼴로 만든다
 *   — 일기장 캘린더 앱(iphone-calendar-2026)의 근무표 가져오기가 "/" 앞을 근무 코드로 읽는다
 */
function buildVEvent(day: DaySchedule, schedule: ParsedSchedule, pairLabel: string | null = null): string {
  const y = schedule.year;
  const m = pad(schedule.month);
  const dateNum = Number(day.date);
  const d = pad(dateNum);
  const end = new Date(y, schedule.month - 1, dateNum + 1);
  const dtStart = `${y}${m}${d}`;
  const dtEnd = `${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}`;

  const leader = day.isLeader ? "👍 " : "";
  const label = shiftLabel(day, schedule.targetName);
  const titleLabel = pairLabel ? `${formatShiftDisplay(day.myShift)}/${pairLabel}` : label;
  const summary = escapeIcsText(`${leader}${schedule.targetName} ${titleLabel}`);
  const coworkers = day.sameShiftCoworkers ?? [];
  const descBits = [`${leader}${label}`];
  if (pairLabel) descBits.push(`함께: ${pairLabel}`);
  if (coworkers.length) descBits.push(`같은 근무: ${coworkers.join(", ")}`);
  if (day.relatedCoworkers?.names?.length) {
    descBits.push(`${day.relatedCoworkers.label}: ${day.relatedCoworkers.names.join(", ")}`);
  }
  const description = escapeIcsText(descBits.join("\n"));
  // ASCII UID only — %인코딩/한글 UID는 Google 가져오기 실패 원인
  // 두 사람 일정이 같은 UID면 한 캘린더에서 서로 덮어쓰므로 김현숙은 -b를 붙여 구분
  const person = schedule.targetName === BOARDING_TARGET ? "-b" : "";
  const uid = `${dtStart}-${day.orderIndex}-${schedule.month}${person}@excel-schedule-calendar`;

  return [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${utcStamp()}`,
    `DTSTART;VALUE=DATE:${dtStart}`,
    `DTEND;VALUE=DATE:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    "END:VEVENT",
  ].join("\r\n");
}

/**
 * Google Calendar 가져오기용 최소 ICS (RFC 5545, CRLF, trailing newline).
 * METHOD/X-WR/줄접기/BOM 없음 — Google이 거부하는 요소 제거.
 */
export function buildMonthIcs(schedule: ParsedSchedule, includeRest = true): string {
  const days = validDays(schedule, includeRest);
  return wrapCalendar(days.map((d) => buildVEvent(d, schedule)));
}

/** 엑셀의 전월 말일 열 등으로 같은 날짜가 두 번 있으면 화면(함께 캘린더)처럼 첫 번째만 */
function firstByDate(schedule: ParsedSchedule | null): Map<number, DaySchedule> {
  const map = new Map<number, DaySchedule>();
  for (const day of schedule ? validDays(schedule, true) : []) {
    const date = Number(day.date);
    if (!map.has(date)) map.set(date, day);
  }
  return map;
}

/** "함께" 화면 → ICS 하나: 날짜마다 박종규(👍·PICK UP 등 함께 표기 포함) + 김현숙 일정 */
export function buildDualMonthIcs(ops: ParsedSchedule | null, boarding: ParsedSchedule | null): string {
  const opsByDate = firstByDate(ops);
  const boardingByDate = firstByDate(boarding);
  const events: string[] = [];
  for (let date = 1; date <= 31; date++) {
    const opsDay = opsByDate.get(date);
    const boardingDay = boardingByDate.get(date);
    if (ops && opsDay) events.push(buildVEvent(opsDay, ops, resolvePairLabel(opsDay, boardingDay)));
    if (boarding && boardingDay) events.push(buildVEvent(boardingDay, boarding));
  }
  return wrapCalendar(events);
}

function wrapCalendar(events: string[]): string {
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ExcelScheduleCalendar//Schedule Export//EN",
    "CALSCALE:GREGORIAN",
    ...events,
    "END:VCALENDAR",
  ].join("\r\n");
  return `${body}\r\n`;
}

export function countIcsEvents(schedule: ParsedSchedule, includeRest = true): number {
  return validDays(schedule, includeRest).length;
}

function icsFilename(schedule: ParsedSchedule): string {
  return `schedule_${schedule.year}-${pad(schedule.month)}_${schedule.targetName}.ics`;
}

function triggerAnchorDownload(ics: string, filename: string): void {
  // string → Blob (Uint8Array BlobPart는 TS DOM lib와 충돌)
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * iPhone: Web Share / Desktop: 파일 다운로드
 */
export async function downloadMonthIcs(
  schedule: ParsedSchedule,
  includeRest = true,
): Promise<void> {
  const count = countIcsEvents(schedule, includeRest);
  if (count === 0) {
    alert("내보낼 일정이 없습니다. 월간 일정이 있는지 확인해 주세요.");
    return;
  }

  await deliverIcs(
    buildMonthIcs(schedule, includeRest),
    icsFilename(schedule),
    `${schedule.targetName} ${schedule.year}-${pad(schedule.month)}`,
    count,
    "Google Calendar → 설정 → 가져오기 → 이 파일을 선택하세요.",
  );
}

/** "함께" ICS 내보내기 */
export async function downloadDualMonthIcs(ops: ParsedSchedule | null, boarding: ParsedSchedule | null): Promise<void> {
  const base = ops ?? boarding;
  if (!base) return;
  const ics = buildDualMonthIcs(ops, boarding);
  const count = ics.split("BEGIN:VEVENT").length - 1;
  if (count === 0) {
    alert("내보낼 일정이 없습니다. 월간 일정이 있는지 확인해 주세요.");
    return;
  }
  const ym = `${base.year}-${pad(base.month)}`;
  await deliverIcs(
    ics,
    `schedule_${ym}_함께.ics`,
    `함께 ${ym}`,
    count,
    "캘린더 앱 → 가져오기 → 근무표 파일 (ICS / JSON)에서 이 파일을 선택하세요.",
  );
}

async function deliverIcs(ics: string, filename: string, title: string, count: number, guide: string): Promise<void> {
  const file = new File([ics], filename, { type: "text/calendar;charset=utf-8" });

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data: ShareData) => Promise<void>;
  };

  // 데스크톱(Google 가져오기용)은 공유보다 직접 다운로드가 안정적
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

  if (isMobile) {
    try {
      if (nav.share && nav.canShare?.({ files: [file] })) {
        await nav.share({
          files: [file],
          title,
          text: `근무 일정 ${count}건 ICS`,
        });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
  }

  triggerAnchorDownload(ics, filename);
  if (!isMobile) {
    window.setTimeout(() => {
      alert(
        `ICS ${count}건 저장됨 (${filename})\n\n${guide}`,
      );
    }, 300);
  }
}
