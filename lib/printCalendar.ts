/**
 * 화면에 보이는 월간 캘린더(.ios-month-wrap)를 A4 가로 1장에 맞춰 인쇄.
 * - 캘린더를 복제해 전용 영역에 넣고, 인쇄 시에는 그 영역만 보이게 함
 * - 높이에 맞춰 zoom을 계산해 한 장에 들어가도록 축소/확대
 */

// A4 가로 297×210mm, 여백 8mm → 281×194mm (96dpi px)
const PAGE_W_PX = Math.floor((281 / 25.4) * 96);
const PAGE_H_PX = Math.floor((194 / 25.4) * 96);
const BASE_LAYOUT_W_PX = 1000;
/** 반올림·프린터 여백 오차 대비 안전 비율 */
const SAFETY = 0.95;

const ROOT_ID = "print-calendar-root";
const STYLE_ID = "print-calendar-style";

function cleanup() {
  document.getElementById(ROOT_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
  document.body.classList.remove("print-calendar-mode");
}

export function printCalendarElement(source?: HTMLElement | null): boolean {
  const el = source ?? document.querySelector<HTMLElement>(".ios-month-wrap");
  if (!el) {
    alert("인쇄할 캘린더가 없습니다.");
    return false;
  }
  cleanup();

  const app = el.closest(".iphone-app");
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.className = app ? app.className : "iphone-app";
  root.style.cssText =
    `position:fixed;left:-20000px;top:0;width:${BASE_LAYOUT_W_PX}px;min-height:0;padding:0;margin:0;` +
    "background:#fff;overflow:visible;";

  const clone = el.cloneNode(true) as HTMLElement;
  const setWidth = (w: number) => {
    root.style.width = `${w}px`;
    clone.style.cssText = `width:${w}px;margin:0;box-shadow:none;border-radius:0;`;
  };
  setWidth(BASE_LAYOUT_W_PX);
  root.appendChild(clone);
  document.body.appendChild(root);

  // 높이 기준 배율 → 그 배율로 페이지 폭을 채우도록 레이아웃 폭을 늘리고 한 번 더 보정
  let layoutW = BASE_LAYOUT_W_PX;
  let scale = 1;
  for (let i = 0; i < 3; i++) {
    const h = clone.getBoundingClientRect().height || PAGE_H_PX;
    scale = Math.min(PAGE_W_PX / layoutW, (PAGE_H_PX * SAFETY) / h);
    const nextW = Math.round(PAGE_W_PX / scale);
    if (Math.abs(nextW - layoutW) < 4) break;
    layoutW = nextW;
    setWidth(layoutW);
  }

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
@page { size: A4 landscape; margin: 8mm; }
@media print {
  html, body { background: #fff !important; height: auto !important; overflow: visible !important; }
  body.print-calendar-mode > *:not(#${ROOT_ID}) { display: none !important; }
  #${ROOT_ID} {
    position: static !important; left: auto !important; width: ${PAGE_W_PX}px !important; max-height: ${PAGE_H_PX}px; overflow: hidden;
    margin: 0 auto !important; background: #fff !important; page-break-inside: avoid; break-inside: avoid;
  }
  #${ROOT_ID} > .ios-month-wrap { zoom: ${scale}; }
  #${ROOT_ID} * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}`;
  document.head.appendChild(style);
  document.body.classList.add("print-calendar-mode");

  window.addEventListener("afterprint", cleanup, { once: true });
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  return true;
}
