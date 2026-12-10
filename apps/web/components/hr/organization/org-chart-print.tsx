"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { PRINT_PAPERS, printScale, type PrintPaper } from "@/lib/hr/org-chart-view";
import { cn } from "@/lib/utils";

const SIGNATORIES = [
  { step: "Prepared by", role: "HR & Administration" },
  { step: "Reviewed by", role: "General Manager" },
  { step: "Approved by", role: "Managing Director" },
];

/**
 * A one-page sign-off sheet holding the organization chart. It is laid out off screen, the chart is scaled
 * to the paper, and the browser's print dialog opens (where "Save as PDF" makes the file).
 */
export function OrgChartPrint({
  paper,
  employeeCount,
  onDone,
  children,
}: {
  paper: PrintPaper;
  employeeCount: number;
  onDone: () => void;
  children: ReactNode;
}) {
  const areaRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; width: number; height: number } | null>(null);
  const [printedOn] = useState(() => new Date());
  const size = PRINT_PAPERS[paper];

  useEffect(() => {
    const area = areaRef.current;
    const chart = chartRef.current;
    if (!area || !chart) return;
    const content = { width: chart.offsetWidth, height: chart.offsetHeight };
    const frame = requestAnimationFrame(() =>
      setFit({ ...content, scale: printScale({ width: area.clientWidth, height: area.clientHeight }, content) }),
    );
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!fit) return;
    const title = document.title;
    // The browser suggests the document title as the PDF file name.
    document.title = `Organization-Chart-${printedOn.toLocaleDateString("en-CA")}`;
    window.addEventListener("afterprint", onDone);
    const timer = window.setTimeout(() => window.print(), 150);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", onDone);
      document.title = title;
    };
  }, [fit, onDone, printedOn]);

  const date = printedOn.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  return createPortal(
    <div data-theme="light" className="org-print print-area">
      <style>{`
        .org-print { position: fixed; top: 0; left: -100000px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          @page { size: ${paper} landscape; margin: 0; }
          html, body { margin: 0 !important; height: auto !important; overflow: visible !important; background: #fff !important; }
          body > *:not(.org-print) { display: none !important; }
          .org-print { position: static; }
        }
      `}</style>
      <div className="flex flex-col overflow-hidden bg-card p-10 text-foreground" style={size}>
        <header className="flex items-end justify-between gap-6 border-b-2 border-foreground pb-2">
          <h1 className="text-2xl font-bold">Company Organization Chart</h1>
          <div className="text-right text-xs">
            <p>Date: {date}</p>
            <p>Employees: {employeeCount}</p>
          </div>
        </header>

        <div ref={areaRef} className="my-4 flex min-h-0 flex-1 items-start justify-center overflow-hidden">
          <div className="shrink-0" style={fit ? { width: fit.width * fit.scale, height: fit.height * fit.scale } : undefined}>
            <div ref={chartRef} className="flex w-max origin-top-left items-start gap-8" style={fit ? { transform: `scale(${fit.scale})` } : undefined}>
              {children}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 text-xs">
          {SIGNATORIES.map((signatory) => (
            <div key={signatory.step} className="border border-foreground/40 p-3">
              <p className="font-semibold">{signatory.step}</p>
              <p className="text-muted-foreground">{signatory.role}</p>
              {/* The signature comes first and is tall enough for a handwritten one and a stamp. */}
              {["Signature", "Name", "Date"].map((line) => (
                <p key={line} className={cn("flex items-end gap-2", line === "Signature" ? "h-28" : "mt-5")}>
                  <span className="w-16">{line}</span>
                  <span className="flex-1 border-b border-foreground/40" />
                </p>
              ))}
            </div>
          ))}
        </div>

        <footer className="mt-2 text-xs text-muted-foreground">Confidential. Company property: do not copy or distribute without approval.</footer>
      </div>
    </div>,
    document.body,
  );
}
