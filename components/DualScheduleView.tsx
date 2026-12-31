"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DaySchedule, ParsedSchedule } from "@/types/schedule";
import { BOARDING_SHIFT_OPTIONS, applyLeaderDates, getDualPairLabel, formatLeaderDateInput, parseLeaderDateInput } from "@/lib/shiftDisplay";
import MergedMonthCalendar from "./MergedMonthCalendar";
import MergedDaySkdPanel from "./MergedDaySkdPanel";
import EditDayModal from "./EditDayModal";
import DualPrintView from "./DualPrintView";
import DualWallpaperView from "./DualWallpaperView";
import LeaderDateBar from "./LeaderDateBar";
import type { PdfExportActions } from "./MonthNavigator";
import type { ToolPanel } from "./IphoneToolTabs";
import { downloadDualMonthIcs, downloadMonthIcs } from "@/lib/exportGoogleIcs";
import { exportElementAsPdf } from "@/lib/exportPdf";
import { printCalendarElement } from "@/lib/printCalendar";
import { exportElementAsWallpaper } from "@/lib/exportWallpaper";
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, clampZoom } from "@/lib/usePinchZoom";

export interface MergedSelectedDay {
  date: number;
  dayOfWeek: string;
  opsDay: DaySchedule | null;
  boardingDay: DaySchedule | null;
}

interface Props {
  year: number;
  month: number;
  opsTarget: string;
  boardingTarget: string;
  opsSchedule: ParsedSchedule | null;
  boardingSchedule: ParsedSchedule | null;
  opsLocked?: boolean;
  boardingLocked?: boolean;
  onOpsScheduleUpdate: (schedule: ParsedSchedule) => void;
  onBoardingScheduleUpdate: (schedule: ParsedSchedule) => void;
  onBackup?: () => void;
  onPdfExportReady?: (actions: PdfExportActions | null) => void;
  toolPanel?: ToolPanel;
}

export default function DualScheduleView({
  year,
  month,
  opsTarget,
  boardingTarget,
  opsSchedule,
  boardingSchedule,
  opsLocked = false,
  boardingLocked = false,
  onOpsScheduleUpdate,
  onBoardingScheduleUpdate,
  onBackup,
  onPdfExportReady,
  toolPanel = null,
}: Props) {
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);
  const [selected, setSelected] = useState<MergedSelectedDay | null>(null);
  const [editState, setEditState] = useState<{ target: "ops" | "boarding"; day: DaySchedule } | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const [isWallpaper, setIsWallpaper] = useState(false);
  const [leaderDateInput, setLeaderDateInput] = useState("");
  const [leaderPickMode, setLeaderPickMode] = useState(false);
  const [familyMode, setFamilyMode] = useState(() => {
    try { return typeof window !== "undefined" && localStorage.getItem("dualFamilyMode") === "1"; } catch { return false; }
  });
  const toggleFamily = useCallback((on: boolean) => {
    setFamilyMode(on);
    try { localStorage.setItem("dualFamilyMode", on ? "1" : "0"); } catch { /* ignore */ }
  }, []);
  const pendingPair = useRef<{ value: string | undefined } | null>(null);
  const printRef = useRef<HTMLDivElement>(null);
  const wallpaperRef = useRef<HTMLDivElement>(null);

  const hasAny = !!opsSchedule || !!boardingSchedule;
  const opsDays = opsSchedule?.days ?? [];
  const boardingDays = boardingSchedule?.days ?? [];
  const zoomOut = () => setZoom((z) => clampZoom(z - ZOOM_STEP));
  const zoomIn = () => setZoom((z) => clampZoom(z + ZOOM_STEP));

  const pdfFilename = `함께근무표_${opsTarget}_${boardingTarget}_${year}년${month}월.pdf`;
  const pdfTitle = `함께 ${year}년 ${month}월 · ${opsTarget}+${boardingTarget}`;

  const handlePdf = useCallback(async (mode: "download" | "share") => {
    if (!hasAny) {
      alert("내보낼 함께 근무표가 없습니다. 먼저 일정을 업로드해 주세요.");
      return;
    }
    setIsPrinting(true);
    await new Promise((r) => setTimeout(r, 100));
    try {
      const el = printRef.current;
      if (!el) return;
      await exportElementAsPdf(el, pdfFilename, {
        mode,
        title: pdfTitle,
        text: `${opsTarget} + ${boardingTarget} 함께 근무표 PDF`,
      });
    } catch (e) {
      console.error(e);
      alert("PDF 생성에 실패했습니다. 다시 시도해 주세요.");
    } finally {
      setIsPrinting(false);
    }
  }, [hasAny, pdfFilename, pdfTitle, opsTarget, boardingTarget]);

  useEffect(() => {
    if (!onPdfExportReady) return;
    onPdfExportReady({
      disabled: !hasAny || isPrinting || isWallpaper,
      onDownload: () => { void handlePdf("download"); },
      onShare: () => { void handlePdf("share"); },
    });
    return () => onPdfExportReady(null);
  }, [onPdfExportReady, handlePdf, hasAny, isPrinting, isWallpaper]);

  const wallpaperFilename = `배경화면_함께_${opsTarget}_${boardingTarget}_${year}년${month}월_1600x900.png`;

  const handleWallpaper = useCallback(async () => {
    if (!hasAny) {
      alert("내보낼 함께 근무표가 없습니다. 먼저 일정을 업로드해 주세요.");
      return;
    }
    setIsWallpaper(true);
    await new Promise((r) => setTimeout(r, 350));
    try {
      const el = wallpaperRef.current;
      if (!el) return;
      await exportElementAsWallpaper(el, wallpaperFilename);
      window.setTimeout(() => {
        alert(
          `배경화면 PNG가 저장되었습니다.\n(${wallpaperFilename})\n\nWindows: 설정 → 개인 설정 → 배경 에서 이미지를 지정하세요.`,
        );
      }, 300);
    } catch (e) {
      console.error(e);
      alert("배경화면 생성에 실패했습니다. 다시 시도해 주세요.");
    } finally {
      setIsWallpaper(false);
    }
  }, [hasAny, wallpaperFilename]);

  const refreshSelected = useCallback((nextOps: DaySchedule[], nextBoarding: DaySchedule[]) => {
    setSelected((prev) => {
      if (!prev) return null;
      const opsDay = nextOps.find((d) => d.date === prev.date) ?? null;
      const boardingDay = nextBoarding.find((d) => d.date === prev.date) ?? null;
      if (!opsDay && !boardingDay) return null;
      return { ...prev, opsDay, boardingDay };
    });
  }, []);

  const persistOps = useCallback((nextDays: DaySchedule[]) => {
    if (!opsSchedule) return;
    const sorted = [...nextDays].sort((a, b) => a.orderIndex - b.orderIndex);
    onOpsScheduleUpdate({ ...opsSchedule, days: sorted });
    refreshSelected(sorted, boardingDays);
  }, [opsSchedule, boardingDays, onOpsScheduleUpdate, refreshSelected]);

  const persistBoarding = useCallback((nextDays: DaySchedule[]) => {
    if (!boardingSchedule) return;
    const sorted = [...nextDays].sort((a, b) => a.orderIndex - b.orderIndex);
    onBoardingScheduleUpdate({ ...boardingSchedule, days: sorted });
    refreshSelected(opsDays, sorted);
  }, [boardingSchedule, opsDays, onBoardingScheduleUpdate, refreshSelected]);

  const handleDeleteOps = useCallback(() => {
    if (!selected?.opsDay || opsLocked || !opsSchedule) return;
    if (!confirm(`${selected.date}일 ${opsTarget} 일정을 삭제할까요?`)) return;
    persistOps(opsDays.filter((d) => d.orderIndex !== selected.opsDay!.orderIndex));
  }, [selected, opsLocked, opsSchedule, opsTarget, opsDays, persistOps]);

  const handleDeleteBoarding = useCallback(() => {
    if (!selected?.boardingDay || boardingLocked || !boardingSchedule) return;
    if (!confirm(`${selected.date}일 ${boardingTarget} 일정을 삭제할까요?`)) return;
    persistBoarding(boardingDays.filter((d) => d.orderIndex !== selected.boardingDay!.orderIndex));
  }, [selected, boardingLocked, boardingSchedule, boardingTarget, boardingDays, persistBoarding]);

  const handleSaveEdit = useCallback((updated: DaySchedule) => {
    if (!editState) return;
    const pair = pendingPair.current;
    pendingPair.current = null;
    const withPair = (d: DaySchedule, value: string | undefined): DaySchedule => {
      const { pairLabel: _omit, ...rest } = d;
      return value === undefined ? rest : { ...rest, pairLabel: value };
    };
    if (editState.target === "ops") {
      const next = pair ? withPair(updated, pair.value) : updated;
      persistOps(opsDays.map((d) => (d.orderIndex === updated.orderIndex ? next : d)));
    } else if (pair && opsSchedule && !opsLocked && boardingSchedule) {
      const sortedOps = opsDays
        .map((d) => (d.date === updated.date ? withPair(d, pair.value) : d))
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const sortedBoarding = boardingDays
        .map((d) => (d.orderIndex === updated.orderIndex ? updated : d))
        .sort((a, b) => a.orderIndex - b.orderIndex);
      onOpsScheduleUpdate({ ...opsSchedule, days: sortedOps });
      onBoardingScheduleUpdate({ ...boardingSchedule, days: sortedBoarding });
      refreshSelected(sortedOps, sortedBoarding);
    } else {
      persistBoarding(boardingDays.map((d) => (d.orderIndex === updated.orderIndex ? updated : d)));
    }
    setEditState(null);
  }, [
    editState, opsDays, boardingDays, opsSchedule, boardingSchedule, opsLocked,
    persistOps, persistBoarding, onOpsScheduleUpdate, onBoardingScheduleUpdate, refreshSelected,
  ]);

  useEffect(() => {
    setLeaderDateInput(formatLeaderDateInput(opsDays));
    setLeaderPickMode(false);
  }, [year, month, opsTarget, opsSchedule?.targetName]);

  useEffect(() => {
    if (toolPanel !== "leader") setLeaderPickMode(false);
  }, [toolPanel]);

  const handleApplyLeaderDate = useCallback(() => {
    if (!opsSchedule || opsLocked) return;
    const dates = parseLeaderDateInput(leaderDateInput);
    if (dates.length === 0) {
      alert("1~31 사이 날짜를 쉼표로 입력해 주세요. (예: 1,3,5)");
      return;
    }
    const { nextDays, applied, missing } = applyLeaderDates(opsDays, dates);
    if (applied.length === 0) {
      alert(`${missing.join(", ")}일 ${opsTarget} 일정이 없습니다. 박종규 탭에서 먼저 업로드해 주세요.`);
      return;
    }
    persistOps(nextDays);
    setLeaderDateInput(applied.join(","));
    if (missing.length > 0) {
      alert(`${applied.join(", ")}일 리더 지정됨. ${missing.join(", ")}일은 일정이 없어 건너뛰었습니다.`);
    }
  }, [opsSchedule, opsLocked, leaderDateInput, opsDays, opsTarget, persistOps]);

  const handleToggleOpsLeader = useCallback((day: DaySchedule) => {
    if (opsLocked) {
      alert("확정된 달입니다. 확정 해제 후 리더 날짜를 지정할 수 있습니다.");
      return;
    }
    const nextDays = opsDays.map((d) =>
      d.orderIndex === day.orderIndex ? { ...d, isLeader: !d.isLeader } : d,
    );
    persistOps(nextDays);
    setLeaderDateInput(formatLeaderDateInput(nextDays));
  }, [opsLocked, opsDays, persistOps]);

  const editOpsDay = editState ? opsDays.find((d) => d.date === editState.day.date) : undefined;
  const editBoardingDay = editState ? boardingDays.find((d) => d.date === editState.day.date) : undefined;

  return (
    <div className={`iphone-schedule-body merged-schedule-body ${selected ? "with-panel" : ""}`}>
      {toolPanel === "manage2" && (
      <div className="iphone-toolbar iphone-toolbar-compact iphone-manage-panel">
        <div className="iphone-toolbar-btns">
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={zoomOut}
            disabled={zoom <= ZOOM_MIN}
          >
            −
          </button>
          <span className="iphone-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={zoomIn}
            disabled={zoom >= ZOOM_MAX}
          >
            +
          </button>
          {onBackup && (
            <button type="button" className="btn btn-sm btn-secondary" onClick={onBackup}>
              PC 저장
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            disabled={!hasAny || isPrinting || isWallpaper}
            onClick={() => {
              void handleWallpaper();
            }}
            title="PC 1600×900 PNG · TODAY 표시"
          >
            배경화면
          </button>
          {opsSchedule && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => {
                void downloadMonthIcs(opsSchedule);
              }}
            >
              ICS {opsTarget}
            </button>
          )}
          {boardingSchedule && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => {
                void downloadMonthIcs(boardingSchedule);
              }}
            >
              ICS {boardingTarget}
            </button>
          )}
          {hasAny && (
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              onClick={() => { void downloadDualMonthIcs(opsSchedule, boardingSchedule); }}
              title="두 사람 근무 + 👍·PICK UP 등 함께 표기를 ICS 하나로"
            >
              ICS 함께
            </button>
          )}
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => printCalendarElement()} title="화면의 캘린더를 A4 가로 1장으로 인쇄">프린트</button>
          <button
            type="button"
            className={`btn btn-sm ${familyMode ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={familyMode}
            onClick={() => toggleFamily(!familyMode)}
            title="박종규 일정을 코드+시간으로 표시"
          >
            FAMILY
          </button>
        </div>
      </div>
      )}

      {opsSchedule && toolPanel === "leader" && (
        <LeaderDateBar
          value={leaderDateInput}
          pickMode={leaderPickMode}
          locked={opsLocked}
          label={`${opsTarget} 리더`}
          inputId="dual-ops-leader-dates"
          onChange={setLeaderDateInput}
          onApply={handleApplyLeaderDate}
          onTogglePickMode={() => setLeaderPickMode((v) => !v)}
        />
      )}
      {toolPanel === "leader" && !opsSchedule && (
        <p className="iphone-tool-empty-hint">{opsTarget} 근무표를 먼저 업로드해 주세요.</p>
      )}

      {!hasAny ? (
        <div className="dual-calendar-empty dual-calendar-empty-main">
          <p>{year}년 {month}월 근무표가 없습니다.</p>
          <p className="dual-calendar-empty-hint">박종규·김현숙 탭에서 각각 업로드해 주세요.</p>
        </div>
      ) : (
        <MergedMonthCalendar
          familyMode={familyMode}
          year={year}
          month={month}
          opsDays={opsDays}
          boardingDays={boardingDays}
          opsTarget={opsTarget}
          boardingTarget={boardingTarget}
          zoom={zoom}
          onZoomChange={setZoom}
          selectedDate={selected?.date ?? null}
          leaderPickMode={leaderPickMode}
          onToggleOpsLeader={handleToggleOpsLeader}
          onSelectCell={(cell) => {
            if (!cell.inMonth || (!cell.opsDay && !cell.boardingDay)) return;
            setSelected({
              date: cell.date,
              dayOfWeek: cell.dayOfWeek,
              opsDay: cell.opsDay,
              boardingDay: cell.boardingDay,
            });
          }}
        />
      )}

      {selected && !editState && (
        <MergedDaySkdPanel
          year={year}
          month={month}
          date={selected.date}
          dayOfWeek={selected.dayOfWeek}
          opsTarget={opsTarget}
          boardingTarget={boardingTarget}
          opsDay={selected.opsDay}
          boardingDay={selected.boardingDay}
          opsDays={opsDays}
          boardingDays={boardingDays}
          opsLocked={opsLocked}
          boardingLocked={boardingLocked}
          onEditOps={() => {
            if (selected.opsDay && !opsLocked) {
              setEditState({ target: "ops", day: selected.opsDay });
            }
          }}
          onDeleteOps={handleDeleteOps}
          onEditBoarding={() => {
            if (selected.boardingDay && !boardingLocked) {
              setEditState({ target: "boarding", day: selected.boardingDay });
            }
          }}
          onDeleteBoarding={handleDeleteBoarding}
          onClose={() => setSelected(null)}
        />
      )}

      {editState && (
        <EditDayModal
          mode="edit"
          day={editState.day}
          year={year}
          month={month}
          shiftOptions={editState.target === "boarding" ? BOARDING_SHIFT_OPTIONS : undefined}
          showPairLabel={!!editOpsDay && !!editBoardingDay && !(editState.target === "boarding" && opsLocked)}
          pairLabelAuto={getDualPairLabel(editOpsDay?.myShift, editBoardingDay?.myShift)}
          pairLabelValue={editOpsDay?.pairLabel}
          onPairLabelChange={(value) => { pendingPair.current = { value }; }}
          onSave={handleSaveEdit}
          onClose={() => { pendingPair.current = null; setEditState(null); }}
        />
      )}

      <div
        style={{
          position: "fixed",
          left: -10000,
          top: 0,
          pointerEvents: "none",
          zIndex: -1,
        }}
        aria-hidden
      >
        <DualPrintView
          ref={printRef}
          year={year}
          month={month}
          opsTarget={opsTarget}
          boardingTarget={boardingTarget}
          opsDays={opsDays}
          boardingDays={boardingDays}
        />
        {isWallpaper && (
          <DualWallpaperView
            ref={wallpaperRef}
            year={year}
            month={month}
            opsTarget={opsTarget}
            boardingTarget={boardingTarget}
            opsDays={opsDays}
            boardingDays={boardingDays}
          />
        )}
      </div>

      {(isPrinting || isWallpaper) && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="bg-slate-800 rounded-xl p-6 text-white">
            <div className="text-3xl mb-2 text-center">⏳</div>
            <p>{isWallpaper ? "배경화면 생성 중..." : "PDF 생성 중..."}</p>
          </div>
        </div>
      )}
    </div>
  );
}
