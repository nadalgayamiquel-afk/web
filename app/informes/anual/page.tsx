"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { getReporteAnualData } from "@/app/actions";
import { useReportClubInfo } from "@/app/lib/useReportClubInfo";
import { ReportNav } from "../ReportNav";

type DayEntry = {
  fecha: string;
  semana: number | null;
  md: string | null;
  rival: string | null;
  evento: string | null;
  carga: number;
  volumen: number;
  intensidad: number;
  hasData: boolean;
};

type GroupMode = "microciclos" | "dias";
type ChartMode = "ambos" | "barras" | "lineas";

function formatShortDate(iso: string): string {
  if (!iso) return "";
  const [, m, d] = iso.split("-");
  return `${d}/${m}`;
}

export default function InformeAnualPage() {
  const { clubName, clubShield, activeTemporada } = useReportClubInfo();
  const [loading, setLoading] = useState(true);
  const [rawDays, setRawDays] = useState<DayEntry[]>([]);

  const [groupMode, setGroupMode] = useState<GroupMode>("microciclos");
  const [chartMode, setChartMode] = useState<ChartMode>("ambos");
  const [metricBar, setMetricBar] = useState<"carga" | "volumen" | "intensidad">("carga");
  const [metricLine, setMetricLine] = useState<"intensidad" | "volumen" | "carga">("intensidad");

  // Dual-handle zoom indices
  const [zoomStartIdx, setZoomStartIdx] = useState(0);
  const [zoomEndIdx, setZoomEndIdx] = useState(0);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    getReporteAnualData()
      .then((res: any) => {
        if (!mounted) return;
        const sessions: any[] = Array.isArray(res?.sesiones) ? res.sesiones : Array.isArray(res) ? res : [];
        const byDate = new Map<string, any>();
        sessions.forEach((s) => {
          if (s?.fecha) byDate.set(s.fecha, s);
        });

        const sortedDates = Array.from(byDate.keys()).sort();
        if (sortedDates.length === 0) {
          setRawDays([]);
          setLoading(false);
          return;
        }

        // Fill every calendar day (both filled and empty) between first and last date
        const start = new Date(sortedDates[0] + "T12:00:00");
        const end = new Date(sortedDates[sortedDates.length - 1] + "T12:00:00");
        const filled: DayEntry[] = [];
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const iso = d.toISOString().slice(0, 10);
          const s = byDate.get(iso);
          const carga = Number(s?.carga) || 0;
          const volumen = Number(s?.volumen) || 0;
          const intensidad = Number(s?.intensidad) || 0;
          filled.push({
            fecha: iso,
            semana: s?.semana ?? null,
            md: s?.md ?? null,
            rival: s?.rival ?? null,
            evento: s?.evento_am ?? s?.evento ?? null,
            carga,
            volumen,
            intensidad,
            hasData: Boolean(s && (carga > 0 || volumen > 0 || intensidad > 0 || s.evento_am || s.rival)),
          });
        }
        setRawDays(filled);
        setZoomStartIdx(0);
        setZoomEndIdx(Math.max(0, filled.length - 1));
      })
      .catch((err) => {
        console.error("Error cargando informe anual:", err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Build items according to groupMode
  const allItems = useMemo(() => {
    if (groupMode === "dias") {
      return rawDays.map((d) => ({
        key: d.fecha,
        label: formatShortDate(d.fecha),
        subLabel: d.md || (d.hasData ? d.evento || "" : "Vacío"),
        fechaInicio: d.fecha,
        fechaFin: d.fecha,
        carga: d.carga,
        volumen: d.volumen,
        intensidad: d.intensidad,
        isEmpty: !d.hasData,
        daysCount: 1,
      }));
    }

    // Group by microciclos (Monday-Sunday weeks)
    const weeks = new Map<string, DayEntry[]>();
    rawDays.forEach((d) => {
      const dt = new Date(d.fecha + "T12:00:00");
      const day = dt.getDay();
      const diffToMon = day === 0 ? -6 : 1 - day;
      const mon = new Date(dt);
      mon.setDate(dt.getDate() + diffToMon);
      const monIso = mon.toISOString().slice(0, 10);
      if (!weeks.has(monIso)) weeks.set(monIso, []);
      weeks.get(monIso)!.push(d);
    });

    return Array.from(weeks.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monIso, days], idx) => {
        const carga = days.reduce((acc, x) => acc + x.carga, 0);
        const volumen = days.reduce((acc, x) => acc + x.volumen, 0);
        const intDays = days.filter((x) => x.intensidad > 0);
        const intensidad = intDays.length > 0 ? Math.round((intDays.reduce((a, x) => a + x.intensidad, 0) / intDays.length) * 10) / 10 : 0;
        const semNum = days.find((x) => x.semana !== null)?.semana ?? idx + 1;
        return {
          key: monIso,
          label: `S${semNum}`,
          subLabel: `${formatShortDate(days[0].fecha)}–${formatShortDate(days[days.length - 1].fecha)}`,
          fechaInicio: days[0].fecha,
          fechaFin: days[days.length - 1].fecha,
          carga,
          volumen,
          intensidad,
          isEmpty: carga === 0 && volumen === 0 && intensidad === 0,
          daysCount: days.length,
        };
      });
  }, [rawDays, groupMode]);

  // Clamp zoom indices when switching groupMode
  const maxIdx = Math.max(0, allItems.length - 1);
  const safeStart = Math.min(zoomStartIdx, maxIdx);
  const safeEnd = Math.max(safeStart, Math.min(zoomEndIdx === 0 && maxIdx > 0 ? maxIdx : zoomEndIdx, maxIdx));

  const visibleItems = useMemo(() => {
    return allItems.slice(safeStart, safeEnd + 1);
  }, [allItems, safeStart, safeEnd]);

  const maxBarVal = useMemo(() => {
    const m = Math.max(1, ...visibleItems.map((i) => i[metricBar]));
    return m;
  }, [visibleItems, metricBar]);

  const maxLineVal = useMemo(() => {
    const m = Math.max(1, ...visibleItems.map((i) => i[metricLine]));
    return m;
  }, [visibleItems, metricLine]);

  const totals = useMemo(() => {
    const carga = visibleItems.reduce((a, b) => a + b.carga, 0);
    const volumen = visibleItems.reduce((a, b) => a + b.volumen, 0);
    const intArr = visibleItems.filter((b) => b.intensidad > 0);
    const intensidad = intArr.length > 0 ? (intArr.reduce((a, b) => a + b.intensidad, 0) / intArr.length).toFixed(1) : "0";
    return { carga, volumen, intensidad };
  }, [visibleItems]);

  // SVG dimensions
  const svgW = Math.max(680, visibleItems.length * (groupMode === "dias" ? 26 : 52));
  const svgH = 260;
  const padL = 44;
  const padR = 44;
  const padT = 22;
  const padB = 42;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const linePoints = visibleItems
    .map((item, idx) => {
      const x = padL + (visibleItems.length <= 1 ? plotW / 2 : (idx / (visibleItems.length - 1)) * plotW);
      const y = padT + plotH - (item[metricLine] / maxLineVal) * plotH;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <main style={{ minHeight: "100vh", background: "#f1f5f9", padding: "16px" }}>
      <ReportNav />

      <div
        style={{
          maxWidth: "1440px",
          margin: "12px auto 0",
          background: "#ffffff",
          borderRadius: "12px",
          border: "1px solid #cbd5e1",
          padding: "18px",
          boxShadow: "0 2px 10px rgba(0,0,0,0.04)",
        }}
      >
        {/* HEADER */}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "12px", borderBottom: "2px solid #e11d48", paddingBottom: "12px", marginBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            {clubShield && <img src={clubShield} alt={clubName} style={{ width: "40px", height: "40px", objectFit: "contain" }} />}
            <div>
              <div style={{ fontSize: "11px", fontWeight: 800, color: "#e11d48", textTransform: "uppercase" }}>
                {clubName} · {activeTemporada}
              </div>
              <h1 style={{ margin: 0, fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>
                INFORME ANUAL — MESOCICLOS Y MICROCICLOS
              </h1>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Link
              href="/informes/mesociclo"
              style={{ padding: "6px 12px", borderRadius: "8px", background: "#f1f5f9", color: "#334155", fontSize: "12px", fontWeight: 800, textDecoration: "none", border: "1px solid #cbd5e1" }}
            >
              Ver Mesociclo
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              style={{ padding: "6px 12px", borderRadius: "8px", background: "#e11d48", color: "#ffffff", fontSize: "12px", fontWeight: 800, border: "none", cursor: "pointer" }}
            >
              📄 Exportar PDF
            </button>
          </div>
        </div>

        {/* CONTROLES: AGRUPACIÓN, TIPO DE GRÁFICO Y MÉTRICAS */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center", justifyContent: "space-between", background: "#f8fafc", padding: "10px 14px", borderRadius: "10px", border: "1px solid #e2e8f0", marginBottom: "14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569" }}>Agrupar:</span>
            <button
              type="button"
              onClick={() => {
                setGroupMode("microciclos");
                setZoomStartIdx(0);
                setZoomEndIdx(0);
              }}
              style={{
                padding: "5px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: groupMode === "microciclos" ? "#1e3a8a" : "#ffffff",
                color: groupMode === "microciclos" ? "#ffffff" : "#334155",
                fontSize: "11.5px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Por Microciclos
            </button>
            <button
              type="button"
              onClick={() => {
                setGroupMode("dias");
                setZoomStartIdx(0);
                setZoomEndIdx(0);
              }}
              style={{
                padding: "5px 10px",
                borderRadius: "6px",
                border: "1px solid #cbd5e1",
                background: groupMode === "dias" ? "#1e3a8a" : "#ffffff",
                color: groupMode === "dias" ? "#ffffff" : "#334155",
                fontSize: "11.5px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Por Días (Llenos y Vacíos)
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            <span style={{ fontSize: "11px", fontWeight: 800, color: "#475569" }}>Gráfico:</span>
            {(["ambos", "barras", "lineas"] as ChartMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setChartMode(m)}
                style={{
                  padding: "5px 10px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                  background: chartMode === m ? "#0284c7" : "#ffffff",
                  color: chartMode === m ? "#ffffff" : "#334155",
                  fontSize: "11.5px",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {m === "ambos" ? "Barras + Líneas" : m === "barras" ? "Solo Barras" : "Solo Líneas"}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "11.5px", fontWeight: 700 }}>
            <label style={{ color: "#1e3a8a" }}>
              Barras:
              <select value={metricBar} onChange={(e) => setMetricBar(e.target.value as any)} style={{ marginLeft: "4px", padding: "4px 6px", borderRadius: "6px", border: "1px solid #cbd5e1", fontWeight: 800 }}>
                <option value="carga">Carga</option>
                <option value="volumen">Volumen</option>
                <option value="intensidad">Intensidad</option>
              </select>
            </label>
            <label style={{ color: "#e11d48" }}>
              Línea:
              <select value={metricLine} onChange={(e) => setMetricLine(e.target.value as any)} style={{ marginLeft: "4px", padding: "4px 6px", borderRadius: "6px", border: "1px solid #cbd5e1", fontWeight: 800 }}>
                <option value="intensidad">Intensidad</option>
                <option value="volumen">Volumen</option>
                <option value="carga">Carga</option>
              </select>
            </label>
          </div>
        </div>

        {/* KPI SUMMARY */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", marginBottom: "14px" }}>
          <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "10px 12px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#1d4ed8" }}>CARGA TOTAL (RANGO)</div>
            <div style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{totals.carga.toLocaleString()}</div>
          </div>
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: "8px", padding: "10px 12px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#15803d" }}>VOLUMEN TOTAL (MIN)</div>
            <div style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{totals.volumen.toLocaleString()}</div>
          </div>
          <div style={{ background: "#fff1f2", border: "1px solid #fecdd3", borderRadius: "8px", padding: "10px 12px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#be123c" }}>INTENSIDAD MEDIA</div>
            <div style={{ fontSize: "20px", fontWeight: 900, color: "#0f172a" }}>{totals.intensidad}</div>
          </div>
          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "8px", padding: "10px 12px" }}>
            <div style={{ fontSize: "10.5px", fontWeight: 800, color: "#475569" }}>RANGO FILTRADO</div>
            <div style={{ fontSize: "13px", fontWeight: 900, color: "#0f172a", marginTop: "4px" }}>
              {visibleItems[0]?.fechaInicio || "-"} → {visibleItems[visibleItems.length - 1]?.fechaFin || "-"}
            </div>
          </div>
        </div>

        {/* ZOOM CON DOS PUNTOS MÓVILES PARA FILTRAR ENTRE FECHAS */}
        {allItems.length > 1 && (
          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "10px 14px", marginBottom: "14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", fontWeight: 800, color: "#334155", marginBottom: "6px" }}>
              <span>🔍 Zoom de fechas (2 puntos móviles): {allItems[safeStart]?.fechaInicio} — {allItems[safeEnd]?.fechaFin}</span>
              <button
                type="button"
                onClick={() => {
                  setZoomStartIdx(0);
                  setZoomEndIdx(maxIdx);
                }}
                style={{ border: "none", background: "transparent", color: "#0284c7", fontWeight: 800, cursor: "pointer", fontSize: "11px" }}
              >
                Restablecer zoom
              </button>
            </div>
            <div style={{ position: "relative", height: "28px", display: "flex", alignItems: "center" }}>
              <div style={{ position: "absolute", left: 0, right: 0, height: "6px", background: "#e2e8f0", borderRadius: "999px" }} />
              <div
                style={{
                  position: "absolute",
                  left: `${(safeStart / maxIdx) * 100}%`,
                  width: `${((safeEnd - safeStart) / maxIdx) * 100}%`,
                  height: "6px",
                  background: "#0284c7",
                  borderRadius: "999px",
                }}
              />
              <input
                type="range"
                min={0}
                max={maxIdx}
                value={safeStart}
                onChange={(e) => setZoomStartIdx(Math.min(Number(e.target.value), safeEnd))}
                style={{ position: "absolute", width: "100%", pointerEvents: "auto", accentColor: "#1e3a8a", background: "transparent" }}
              />
              <input
                type="range"
                min={0}
                max={maxIdx}
                value={safeEnd}
                onChange={(e) => setZoomEndIdx(Math.max(Number(e.target.value), safeStart))}
                style={{ position: "absolute", width: "100%", pointerEvents: "auto", accentColor: "#e11d48", background: "transparent" }}
              />
            </div>
          </div>
        )}

        {/* GRÁFICO BARRAS + LÍNEAS */}
        {loading ? (
          <div style={{ padding: "40px", textAlign: "center", fontWeight: 700, color: "#64748b" }}>Cargando datos de temporada...</div>
        ) : visibleItems.length === 0 ? (
          <div style={{ padding: "40px", textAlign: "center", fontWeight: 700, color: "#64748b" }}>No hay datos registrados para mostrar.</div>
        ) : (
          <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "10px", background: "#ffffff" }}>
            <svg width={svgW} height={svgH} style={{ display: "block" }}>
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = padT + plotH - t * plotH;
                return (
                  <g key={t}>
                    <line x1={padL} y1={y} x2={svgW - padR} y2={y} stroke="#e2e8f0" strokeDasharray="3 3" />
                    <text x={padL - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b" fontWeight="700">
                      {Math.round(maxBarVal * t)}
                    </text>
                  </g>
                );
              })}

              {/* Bars */}
              {(chartMode === "barras" || chartMode === "ambos") &&
                visibleItems.map((item, idx) => {
                  const slotW = plotW / Math.max(1, visibleItems.length);
                  const barW = Math.max(6, Math.min(28, slotW * 0.58));
                  const cx = padL + (visibleItems.length <= 1 ? plotW / 2 : (idx / (visibleItems.length - 1)) * plotW);
                  const h = (item[metricBar] / maxBarVal) * plotH;
                  const y = padT + plotH - h;
                  return (
                    <g key={`bar_${item.key}`}>
                      <rect
                        x={cx - barW / 2}
                        y={y}
                        width={barW}
                        height={Math.max(0, h)}
                        rx={3}
                        fill={item.isEmpty ? "#e2e8f0" : "#3b82f6"}
                        opacity={0.85}
                      >
                        <title>{`${item.label} (${item.subLabel}): ${metricBar}=${item[metricBar]} | ${metricLine}=${item[metricLine]}`}</title>
                      </rect>
                      {h > 14 && (
                        <text x={cx} y={y - 3} textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#1e3a8a">
                          {item[metricBar]}
                        </text>
                      )}
                    </g>
                  );
                })}

              {/* Line */}
              {(chartMode === "lineas" || chartMode === "ambos") && visibleItems.length > 0 && (
                <g>
                  <polyline fill="none" stroke="#e11d48" strokeWidth="2.5" points={linePoints} />
                  {visibleItems.map((item, idx) => {
                    const cx = padL + (visibleItems.length <= 1 ? plotW / 2 : (idx / (visibleItems.length - 1)) * plotW);
                    const cy = padT + plotH - (item[metricLine] / maxLineVal) * plotH;
                    return (
                      <circle key={`pt_${item.key}`} cx={cx} cy={cy} r={3.5} fill="#e11d48" stroke="#ffffff" strokeWidth="1.5">
                        <title>{`${item.label}: ${metricLine}=${item[metricLine]}`}</title>
                      </circle>
                    );
                  })}
                </g>
              )}

              {/* X-axis labels */}
              {visibleItems.map((item, idx) => {
                const cx = padL + (visibleItems.length <= 1 ? plotW / 2 : (idx / (visibleItems.length - 1)) * plotW);
                return (
                  <g key={`lbl_${item.key}`}>
                    <text x={cx} y={svgH - 22} textAnchor="middle" fontSize="8.5" fontWeight="800" fill={item.isEmpty ? "#94a3b8" : "#0f172a"}>
                      {item.label}
                    </text>
                    <text x={cx} y={svgH - 10} textAnchor="middle" fontSize="7.5" fontWeight="600" fill="#64748b">
                      {item.subLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>
    </main>
  );
}
