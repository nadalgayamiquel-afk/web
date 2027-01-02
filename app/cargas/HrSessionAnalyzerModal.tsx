"use client";

import React, { useMemo, useState } from "react";

export type HrSample = { ts: number; bpm: number; zone?: number };

export type HrDeviceSession = {
  id: string;
  name: string;
  playerId: string;
  history: HrSample[];
  zoneSeconds?: [number, number, number, number, number];
  kcal?: number;
};

export type HrTaskPeriod = {
  id: string;
  name: string;
  startTs: number;
  endTs: number;
  locked?: boolean;
  // Overrides por jugador_id: { [playerId]: { startTs, endTs } }
  playerOverrides?: Record<string, { startTs: number; endTs: number }>;
};

type Props = {
  isOpen: boolean;
  onClose: () => void;
  sessionDate: string;
  devices: HrDeviceSession[];
  jugadores: any[];
  gpsRecordsForDate: any[];
  onSaveSession: (payload: {
    periods: HrTaskPeriod[];
    saveToTests: boolean;
    summaryByPlayer: Array<{
      jugador_id: string;
      jugador_nombre: string;
      zones: [number, number, number, number, number];
      avgBpm: number;
      maxBpm: number;
      durationSec: number;
    }>;
  }) => Promise<void>;
};

const ZONE_BANDS = [
  { label: "Z1", minPct: 0.5, maxPct: 0.6, color: "rgba(148, 163, 184, 0.18)" },
  { label: "Z2", minPct: 0.6, maxPct: 0.7, color: "rgba(59, 130, 246, 0.18)" },
  { label: "Z3", minPct: 0.7, maxPct: 0.8, color: "rgba(34, 197, 94, 0.18)" },
  { label: "Z4", minPct: 0.8, maxPct: 0.9, color: "rgba(245, 158, 11, 0.22)" },
  { label: "Z5", minPct: 0.9, maxPct: 1.05, color: "rgba(239, 68, 68, 0.22)" },
];

function fmtTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function parseTimeOnDate(dateStr: string, hhmmss: string): number | null {
  const m = String(hhmmss || "").trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(`${dateStr}T${m[1].padStart(2, "0")}:${m[2]}:${m[3] || "00"}`);
  const t = d.getTime();
  return Number.isFinite(t) ? t : null;
}

export default function HrSessionAnalyzerModal({
  isOpen,
  onClose,
  sessionDate,
  devices,
  jugadores,
  gpsRecordsForDate,
  onSaveSession,
}: Props) {
  const [savedSessions, setSavedSessions] = useState<Array<{ id: string; title?: string; date: string; savedAt: number; linkedGps?: boolean; periods: HrTaskPeriod[]; devices: HrDeviceSession[] }>>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem("hr_analyzed_sessions_v1");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [activeSavedSessionId, setActiveSavedSessionId] = useState<string>("LIVE");
  const [activeTab, setActiveTab] = useState<"sesiones" | "cortar">("sesiones");
  const [sessionTitle, setSessionTitle] = useState<string>("Sesión de entrenamiento");
  const [linkedGps, setLinkedGps] = useState<boolean>(false);
  const [openSessionMenuId, setOpenSessionMenuId] = useState<string | null>(null);

  const effectiveDevices = useMemo(() => {
    if (activeSavedSessionId === "LIVE") {
      const hasLive = devices.some((d) => Array.isArray(d.history) && d.history.length > 0);
      if (hasLive) return devices;
      if (typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("ble_live_session_v1");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed?.devices) && parsed.devices.some((d: any) => d.history?.length > 0)) {
              return parsed.devices;
            }
          }
        } catch {}
      }
      return devices;
    }
    const found = savedSessions.find((s) => s.id === activeSavedSessionId);
    return found ? found.devices : devices;
  }, [activeSavedSessionId, savedSessions, devices]);

  const activeDevices = useMemo(
    () => effectiveDevices.filter((d) => Array.isArray(d.history) && d.history.length > 0),
    [effectiveDevices]
  );

  const { minTs, maxTs } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    activeDevices.forEach((d) => {
      d.history.forEach((h) => {
        if (h.ts < min) min = h.ts;
        if (h.ts > max) max = h.ts;
      });
    });
    if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) {
      const now = Date.now();
      return { minTs: now - 3600 * 1000, maxTs: now };
    }
    return { minTs: min, maxTs: max };
  }, [activeDevices]);

  const [periods, setPeriods] = useState<HrTaskPeriod[]>(() => [
    { id: `p_${Date.now()}`, name: "Sesión Completa", startTs: minTs, endTs: maxTs, locked: true },
  ]);
  const [newCutMins, setNewCutMins] = useState<number>(10);
  const [selectedPlayerFilter, setSelectedPlayerFilter] = useState<string>("ALL");
  const [lagOffsetSec, setLagOffsetSec] = useState<number>(0);
  const [saveToTests, setSaveToTests] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [dragState, setDragState] = useState<{
    periodId: string;
    edge: "start" | "end";
    playerId?: string;
    svgRectLeft: number;
    svgRectWidth: number;
  } | null>(null);

  // Media del equipo por bucket de 10s
  const teamSeries = useMemo(() => {
    const step = 10000;
    const buckets: Array<{ ts: number; bpm: number }> = [];
    for (let t = minTs; t <= maxTs; t += step) {
      let sum = 0;
      let cnt = 0;
      activeDevices.forEach((d) => {
        const s = d.history.find((h) => Math.abs(h.ts - t) <= step / 2);
        if (s && s.bpm > 0) {
          sum += s.bpm;
          cnt++;
        }
      });
      if (cnt > 0) buckets.push({ ts: t, bpm: Math.round(sum / cnt) });
    }
    return buckets;
  }, [activeDevices, minTs, maxTs]);

  const handleLinkGpsCuts = () => {
    const extracted: HrTaskPeriod[] = [];
    const seen = new Set<string>();
    (gpsRecordsForDate || []).forEach((r: any, idx: number) => {
      const tName = String(r.tarea || r.metricas?.Tarea || r.metricas?.tarea || r.drill || "").trim();
      if (!tName || /^(total|session|sesión|full)$/i.test(tName) || seen.has(tName.toLowerCase())) return;
      seen.add(tName.toLowerCase());
      const startStr = r.hora_inicio || r.metricas?.["Hora Inicio"] || r.metricas?.Inicio || "";
      const endStr = r.hora_fin || r.metricas?.["Hora Fin"] || r.metricas?.Fin || "";
      const sTs = parseTimeOnDate(sessionDate, startStr) ?? minTs + idx * 10 * 60000;
      const eTs = parseTimeOnDate(sessionDate, endStr) ?? Math.min(maxTs, sTs + 12 * 60000);
      extracted.push({
        id: `gps_${Date.now()}_${idx}`,
        name: tName,
        startTs: Math.max(minTs, Math.min(maxTs, sTs + lagOffsetSec * 1000)),
        endTs: Math.max(minTs, Math.min(maxTs, eTs + lagOffsetSec * 1000)),
      });
    });
    if (extracted.length > 0) {
      setPeriods(extracted);
      setLinkedGps(true);
    } else {
      alert("No se encontraron tareas con horario en DB GPS para esta fecha. Puedes añadir cortes manuales.");
    }
  };

  const handleShiftAll = (deltaSec: number) => {
    setLagOffsetSec((prev) => prev + deltaSec);
    setPeriods((prev) =>
      prev.map((p) => ({
        ...p,
        startTs: Math.max(minTs, Math.min(maxTs, p.startTs + deltaSec * 1000)),
        endTs: Math.max(minTs, Math.min(maxTs, p.endTs + deltaSec * 1000)),
      }))
    );
  };

  const handlePeriodEdgePointerDown = (
    e: React.PointerEvent<SVGGElement>,
    periodId: string,
    edge: "start" | "end",
    playerId?: string
  ) => {
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    setDragState({ periodId, edge, playerId, svgRectLeft: rect.left, svgRectWidth: rect.width });
  };

  React.useEffect(() => {
    if (!dragState) return;
    const onMove = (ev: PointerEvent) => {
      const padLFrac = 42 / 760;
      const padRFrac = 12 / 760;
      const plotLeft = dragState.svgRectLeft + dragState.svgRectWidth * padLFrac;
      const plotWidth = dragState.svgRectWidth * (1 - padLFrac - padRFrac);
      const ratio = Math.max(0, Math.min(1, (ev.clientX - plotLeft) / Math.max(1, plotWidth)));
      const newTs = Math.round(minTs + ratio * (maxTs - minTs));

      setPeriods((prev) =>
        prev.map((p) => {
          if (p.id !== dragState.periodId || p.locked) return p;
          if (dragState.playerId) {
            const cur = p.playerOverrides?.[dragState.playerId] || { startTs: p.startTs, endTs: p.endTs };
            const updated =
              dragState.edge === "start"
                ? { startTs: Math.min(newTs, cur.endTs - 5000), endTs: cur.endTs }
                : { startTs: cur.startTs, endTs: Math.max(newTs, cur.startTs + 5000) };
            return { ...p, playerOverrides: { ...(p.playerOverrides || {}), [dragState.playerId]: updated } };
          }
          return dragState.edge === "start"
            ? { ...p, startTs: Math.min(newTs, p.endTs - 5000) }
            : { ...p, endTs: Math.max(newTs, p.startTs + 5000) };
        })
      );
    };
    const onUp = () => setDragState(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [dragState, minTs, maxTs]);

  const renderTimelineSvg = (samples: HrSample[], fcMax: number, playerId?: string) => {
    const W = 760;
    const H = 155;
    const padL = 42;
    const padR = 12;
    const padT = 16;
    const padB = 22;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const minBpm = Math.round(fcMax * 0.45);
    const maxBpm = Math.round(fcMax * 1.05);
    const xOf = (ts: number) => padL + ((ts - minTs) / Math.max(1, maxTs - minTs)) * plotW;
    const yOf = (bpm: number) => padT + plotH - ((Math.max(minBpm, Math.min(maxBpm, bpm)) - minBpm) / Math.max(1, maxBpm - minBpm)) * plotH;

    const pts = samples.map((s) => `${xOf(s.ts).toFixed(1)},${yOf(s.bpm).toFixed(1)}`).join(" ");
    const xTicks = Array.from({ length: 7 }, (_, i) => minTs + (i / 6) * (maxTs - minTs));

    return (
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "155px", display: "block", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#ffffff", userSelect: "none" }}>
        {ZONE_BANDS.map((z) => {
          const yTop = yOf(fcMax * z.maxPct);
          const yBot = yOf(fcMax * z.minPct);
          const bpmVal = Math.round(fcMax * z.minPct);
          return (
            <g key={z.label}>
              <rect x={padL} y={yTop} width={plotW} height={Math.max(0, yBot - yTop)} fill={z.color} />
              <line x1={padL} y1={yBot} x2={W - padR} y2={yBot} stroke="#e2e8f0" strokeWidth={0.7} />
              <text x={padL - 4} y={yBot + 3} fontSize="8.5" fontWeight="700" fill="#475569" textAnchor="end">
                {bpmVal}
              </text>
            </g>
          );
        })}
        {/* Eje X: horas */}
        <line x1={padL} y1={padT + plotH} x2={W - padR} y2={padT + plotH} stroke="#94a3b8" strokeWidth={1} />
        {xTicks.map((t, i) => {
          const x = xOf(t);
          const label = new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          return (
            <g key={i}>
              <line x1={x} y1={padT + plotH} x2={x} y2={padT + plotH + 4} stroke="#94a3b8" strokeWidth={1} />
              <text x={x} y={H - 5} fontSize="8.5" fontWeight="700" fill="#475569" textAnchor="middle">
                {label}
              </text>
            </g>
          );
        })}
        {pts && <polyline fill="none" stroke="#dc2626" strokeWidth={1.8} points={pts} />}
        {periods.map((p) => {
          const ov = playerId ? p.playerOverrides?.[playerId] : undefined;
          const sTs = ov?.startTs ?? p.startTs;
          const eTs = ov?.endTs ?? p.endTs;
          const x1 = xOf(sTs);
          const x2 = xOf(eTs);
          return (
            <g key={p.id}>
              <rect x={x1} y={padT} width={Math.max(2, x2 - x1)} height={plotH} fill="rgba(30, 58, 138, 0.08)" stroke="#1e3a8a" strokeWidth={1.5} />
              <text x={x1 + 5} y={padT + 11} fontSize="9.5" fontWeight="800" fill="#1e3a8a">
                {p.name}
              </text>
              {/* Handle inicio */}
              {!p.locked && (
                <g onPointerDown={(e) => handlePeriodEdgePointerDown(e, p.id, "start", playerId)} style={{ cursor: "ew-resize" }}>
                  <rect x={x1 - 5} y={padT + plotH / 2 - 11} width={10} height={22} rx={4} fill="#ffffff" stroke="#1e3a8a" strokeWidth={1.5} />
                  <text x={x1} y={padT + plotH / 2 + 3} fontSize="9" fontWeight="900" fill="#1e3a8a" textAnchor="middle">⋮</text>
                </g>
              )}
              {/* Handle fin */}
              {!p.locked && (
                <g onPointerDown={(e) => handlePeriodEdgePointerDown(e, p.id, "end", playerId)} style={{ cursor: "ew-resize" }}>
                  <rect x={x2 - 5} y={padT + plotH / 2 - 11} width={10} height={22} rx={4} fill="#ffffff" stroke="#1e3a8a" strokeWidth={1.5} />
                  <text x={x2} y={padT + plotH / 2 + 3} fontSize="9" fontWeight="900" fill="#1e3a8a" textAnchor="middle">⋮</text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    );
  };

  const visibleDevices = selectedPlayerFilter === "ALL"
    ? activeDevices
    : activeDevices.filter((d) => d.playerId === selectedPlayerFilter);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const summaryByPlayer = activeDevices.map((d) => {
        const jug = (jugadores || []).find((j: any) => j.id === d.playerId);
        const fcMax = Number(jug?.fc_max || 190);
        const zones: [number, number, number, number, number] = [0, 0, 0, 0, 0];
        let sum = 0;
        let maxBpm = 0;
        d.history.forEach((h) => {
          sum += h.bpm;
          if (h.bpm > maxBpm) maxBpm = h.bpm;
          const pct = h.bpm / fcMax;
          if (pct >= 0.9) zones[4]++;
          else if (pct >= 0.8) zones[3]++;
          else if (pct >= 0.7) zones[2]++;
          else if (pct >= 0.6) zones[1]++;
          else zones[0]++;
        });
        return {
          jugador_id: d.playerId || d.id,
          jugador_nombre: jug ? (jug.apodo || jug.nombre) : d.name,
          zones,
          avgBpm: d.history.length > 0 ? Math.round(sum / d.history.length) : 0,
          maxBpm,
          durationSec: d.history.length,
        };
      });
      await onSaveSession({ periods, saveToTests, summaryByPlayer });
      try {
        const entryId = activeSavedSessionId !== "LIVE" ? activeSavedSessionId : `hr_ses_${sessionDate}_${Date.now()}`;
        const nextEntry = { id: entryId, title: sessionTitle.trim() || "Sesión de entrenamiento", date: sessionDate, savedAt: Date.now(), linkedGps, periods, devices: activeDevices };
        const nextList = [nextEntry, ...savedSessions.filter((s) => s.id !== entryId)].slice(0, 30);
        setSavedSessions(nextList);
        localStorage.setItem("hr_analyzed_sessions_v1", JSON.stringify(nextList));
      } catch {}
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.65)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: "14px" }}>
      <div style={{ background: "#ffffff", borderRadius: "14px", width: "100%", maxWidth: "1120px", maxHeight: "92vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 20px 50px rgba(0,0,0,0.3)" }}>
        <div style={{ padding: "12px 18px", background: "#0f172a", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ fontWeight: 900, fontSize: "14px", display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", background: "#1e293b", padding: "3px", borderRadius: "8px", gap: "3px" }}>
              <button
                type="button"
                onClick={() => setActiveTab("sesiones")}
                style={{ padding: "5px 10px", borderRadius: "6px", border: "none", background: activeTab === "sesiones" ? "#ffffff" : "transparent", color: activeTab === "sesiones" ? "#0f172a" : "#cbd5e1", fontSize: "11.5px", fontWeight: 800, cursor: "pointer" }}
              >
                📋 Sesiones ({savedSessions.length + (activeDevices.length > 0 ? 1 : 0)})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("cortar")}
                style={{ padding: "5px 10px", borderRadius: "6px", border: "none", background: activeTab === "cortar" ? "#ffffff" : "transparent", color: activeTab === "cortar" ? "#0f172a" : "#cbd5e1", fontSize: "11.5px", fontWeight: 800, cursor: "pointer" }}
              >
                ✂️ Cortar / Analizar
              </button>
            </div>
            {activeTab === "cortar" && (
              <input
                type="text"
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                placeholder="Título de la sesión..."
                style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #475569", background: "#1e293b", color: "#ffffff", fontSize: "12px", fontWeight: 800, width: "190px", outline: "none" }}
              />
            )}
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={handleLinkGpsCuts} style={{ padding: "6px 10px", borderRadius: "6px", border: "none", background: "#2563eb", color: "#ffffff", fontSize: "11.5px", fontWeight: 800, cursor: "pointer" }}>
              🔗 Enlazar cortes del GPS
            </button>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "3px", background: "#f59e0b", padding: "3px 6px", borderRadius: "6px" }}>
              <button
                type="button"
                title="Añadir corte ANTES del último corte"
                onClick={() => {
                  const durMs = Math.max(1, newCutMins) * 60000;
                  const ref = periods[periods.length - 1];
                  const isFullSession = !ref || /sesi[oó]n completa/i.test(ref.name);
                  const startTs = isFullSession ? minTs : Math.max(minTs, ref.startTs - durMs);
                  const endTs = isFullSession ? Math.min(maxTs, minTs + durMs) : ref.startTs;
                  setPeriods((prev) => [...prev, { id: `m_${Date.now()}`, name: `Tarea ${prev.length + 1}`, startTs, endTs }]);
                }}
                style={{ padding: "3px 6px", borderRadius: "4px", border: "none", background: "rgba(255,255,255,0.22)", color: "#ffffff", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}
              >
                ◀ Pre
              </button>
              <input
                type="number"
                min={1}
                value={newCutMins}
                onChange={(e) => setNewCutMins(Math.max(1, Number(e.target.value) || 1))}
                title="Duración del nuevo corte (min)"
                style={{ width: "36px", padding: "2px 3px", borderRadius: "4px", border: "none", fontSize: "11px", fontWeight: 800, textAlign: "center", color: "#0f172a" }}
              />
              <span style={{ fontSize: "10px", fontWeight: 800, color: "#ffffff" }}>m</span>
              <button
                type="button"
                title="Añadir corte DESPUÉS del último corte"
                onClick={() => {
                  const durMs = Math.max(1, newCutMins) * 60000;
                  const ref = periods[periods.length - 1];
                  const isFullSession = !ref || /sesi[oó]n completa/i.test(ref.name);
                  const startTs = isFullSession ? minTs : (ref.endTs < maxTs ? ref.endTs : minTs);
                  const endTs = Math.min(maxTs, startTs + durMs);
                  setPeriods((prev) => [...prev, { id: `m_${Date.now()}`, name: `Tarea ${prev.length + 1}`, startTs, endTs }]);
                }}
                style={{ padding: "3px 6px", borderRadius: "4px", border: "none", background: "rgba(255,255,255,0.22)", color: "#ffffff", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}
              >
                Post ▶
              </button>
            </div>
            <button type="button" onClick={() => handleShiftAll(-15)} style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #475569", background: "transparent", color: "#ffffff", fontSize: "11px", fontWeight: 700, cursor: "pointer" }}>
              ◀ -15s
            </button>
            <button type="button" onClick={() => handleShiftAll(15)} style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #475569", background: "transparent", color: "#ffffff", fontSize: "11px", fontWeight: 700, cursor: "pointer" }}>
              +15s ▶
            </button>
            <button type="button" onClick={onClose} style={{ padding: "6px 10px", borderRadius: "6px", border: "none", background: "#ef4444", color: "#ffffff", fontSize: "11.5px", fontWeight: 800, cursor: "pointer" }}>
              Cerrar
            </button>
          </div>
        </div>

        <div style={{ padding: "14px 18px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "14px" }}>
          {activeTab === "sesiones" ? (
            <div style={{ background: "#ffffff", borderRadius: "10px", border: "1px solid #e2e8f0", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                <thead>
                  <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#f8fafc", color: "#64748b", fontSize: "11px", textAlign: "left" }}>
                    <th style={{ padding: "10px 12px" }}>Fecha y Hora</th>
                    <th style={{ padding: "10px 12px" }}>Sesión</th>
                    <th style={{ padding: "10px 8px", textAlign: "center" }}>Cortes</th>
                    <th style={{ padding: "10px 8px", textAlign: "center" }}>Jugadores</th>
                    <th style={{ padding: "10px 8px", textAlign: "center" }} title="Enlazado con GPS">GPS</th>
                    <th style={{ padding: "10px 8px", textAlign: "center" }} title="Estado de cortes">Estado</th>
                    <th style={{ padding: "10px 12px", textAlign: "right" }}>Acción</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...(activeDevices.length > 0
                      ? [{ id: "LIVE", title: sessionTitle || "Sesión actual / recuperada", date: sessionDate, savedAt: Date.now(), linkedGps, periods, devices: activeDevices }]
                      : []),
                    ...savedSessions,
                  ].map((ses) => {
                    const pNames = (ses.devices || [])
                      .map((d) => {
                        const jug = (jugadores || []).find((j: any) => j.id === d.playerId);
                        return jug ? (jug.apodo || jug.nombre) : d.name;
                      })
                      .join(", ");
                    const isCut = (ses.periods?.length || 0) > 1;
                    const tStart = ses.devices?.[0]?.history?.[0]?.ts;
                    const tEnd = ses.devices?.[0]?.history?.[ses.devices[0].history.length - 1]?.ts;
                    const timeRange = tStart && tEnd ? `${fmtTime(tStart).slice(0, 5)} - ${fmtTime(tEnd).slice(0, 5)}` : new Date(ses.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                    return (
                      <tr key={ses.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                        <td style={{ padding: "10px 12px", fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap" }}>
                          {ses.date} <span style={{ color: "#64748b", fontWeight: 600 }}>{timeRange}</span>
                        </td>
                        <td style={{ padding: "10px 12px", fontWeight: 800, color: "#0f172a" }}>
                          {ses.title || "Sesión de entrenamiento"}
                          {ses.id === "LIVE" && <span style={{ marginLeft: "6px", fontSize: "10px", padding: "1px 6px", borderRadius: "999px", background: "#dbeafe", color: "#1e40af" }}>En directo</span>}
                        </td>
                        <td style={{ padding: "10px 8px", textAlign: "center", fontWeight: 800, color: "#1e3a8a" }}>
                          {ses.periods?.length || 1}
                        </td>
                        <td style={{ padding: "10px 8px", textAlign: "center" }}>
                          <span
                            title={pNames || "Sin jugadores"}
                            style={{ display: "inline-block", padding: "2px 8px", borderRadius: "999px", background: "#f1f5f9", color: "#0f172a", fontWeight: 800, cursor: "help" }}
                          >
                            {ses.devices?.length || 0}
                          </span>
                        </td>
                        <td style={{ padding: "10px 8px", textAlign: "center" }}>
                          <span title={ses.linkedGps ? "Enlazada con GPS" : "Sin enlazar con GPS"} style={{ fontSize: "13px", opacity: ses.linkedGps ? 1 : 0.3 }}>
                            🔗
                          </span>
                        </td>
                        <td style={{ padding: "10px 8px", textAlign: "center" }}>
                          <span
                            title={isCut ? "Sesión cortada" : "Pendiente de cortar"}
                            style={{
                              display: "inline-block",
                              width: "11px",
                              height: "11px",
                              borderRadius: "50%",
                              background: isCut ? "#22c55e" : "#f59e0b",
                            }}
                          />
                        </td>
                        <td style={{ padding: "10px 12px", textAlign: "right", position: "relative" }}>
                          <button
                            type="button"
                            onClick={() => setOpenSessionMenuId(openSessionMenuId === ses.id ? null : ses.id)}
                            title="Opciones de sesión"
                            style={{ padding: "5px 9px", borderRadius: "6px", border: "none", background: "#86efac", color: "#14532d", fontWeight: 900, cursor: "pointer", fontSize: "13px" }}
                          >
                            ⋮
                          </button>
                          {openSessionMenuId === ses.id && (
                            <div
                              style={{
                                position: "absolute",
                                right: "12px",
                                top: "calc(100% - 4px)",
                                background: "#ffffff",
                                border: "1px solid #cbd5e1",
                                borderRadius: "8px",
                                boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
                                padding: "4px",
                                zIndex: 60,
                                minWidth: "155px",
                                display: "flex",
                                flexDirection: "column",
                                gap: "2px",
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenSessionMenuId(null);
                                  setActiveSavedSessionId(ses.id);
                                  setSessionTitle(ses.title || "Sesión de entrenamiento");
                                  setLinkedGps(Boolean(ses.linkedGps));
                                  if (Array.isArray(ses.periods) && ses.periods.length > 0) setPeriods(ses.periods);
                                  setActiveTab("cortar");
                                }}
                                style={{ padding: "6px 8px", borderRadius: "6px", border: "none", background: "transparent", color: "#0f172a", fontSize: "11.5px", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                              >
                                ✏️ Editar sesión
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenSessionMenuId(null);
                                  const rows = ["Fecha,Sesión,Jugador,Hora,FC (ppm)"];
                                  (ses.devices || []).forEach((d) => {
                                    const jug = (jugadores || []).find((j: any) => j.id === d.playerId);
                                    const pName = jug ? (jug.apodo || jug.nombre) : d.name;
                                    (d.history || []).forEach((h) => {
                                      rows.push(`"${ses.date}","${(ses.title || "Sesión").replace(/"/g, '""')}","${pName}","${fmtTime(h.ts)}",${h.bpm}`);
                                    });
                                  });
                                  const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = `FC_${ses.date}_${(ses.title || "sesion").replace(/\s+/g, "_")}.csv`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                style={{ padding: "6px 8px", borderRadius: "6px", border: "none", background: "transparent", color: "#1e3a8a", fontSize: "11.5px", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                              >
                                📥 Exportar en CSV
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenSessionMenuId(null);
                                  if (ses.id === "LIVE") {
                                    try { localStorage.removeItem("ble_live_session_v1"); } catch {}
                                  } else {
                                    const next = savedSessions.filter((x) => x.id !== ses.id);
                                    setSavedSessions(next);
                                    try { localStorage.setItem("hr_analyzed_sessions_v1", JSON.stringify(next)); } catch {}
                                  }
                                }}
                                style={{ padding: "6px 8px", borderRadius: "6px", border: "none", background: "transparent", color: "#dc2626", fontSize: "11.5px", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                              >
                                🗑️ Eliminar sesión
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
          <>
          {/* Cortes / Periodos */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", background: "#f8fafc", padding: "10px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
            {periods.map((p) => {
              const durMins = Math.max(1, Math.round((p.endTs - p.startTs) / 60000));
              return (
                <div key={p.id} style={{ display: "inline-flex", alignItems: "center", gap: "5px", background: p.locked ? "#f1f5f9" : "#ffffff", padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "11px" }}>
                  <button
                    type="button"
                    onClick={() => setPeriods((prev) => prev.map((x) => (x.id === p.id ? { ...x, locked: !x.locked } : x)))}
                    title={p.locked ? "Desbloquear periodo" : "Bloquear periodo"}
                    style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, fontSize: "12px" }}
                  >
                    {p.locked ? "🔒" : "🔓"}
                  </button>
                  <input
                    type="text"
                    disabled={Boolean(p.locked)}
                    value={p.name}
                    onChange={(e) => setPeriods((prev) => prev.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                    style={{ border: "none", fontWeight: 800, width: "100px", outline: "none", color: "#0f172a", background: "transparent" }}
                  />
                  <span style={{ color: "#64748b", fontWeight: 700 }}>{fmtTime(p.startTs)} - {fmtTime(p.endTs)}</span>
                  <input
                    type="number"
                    min={1}
                    disabled={Boolean(p.locked)}
                    value={durMins}
                    onChange={(e) => {
                      const m = Math.max(1, Number(e.target.value) || 1);
                      setPeriods((prev) =>
                        prev.map((x) => (x.id === p.id ? { ...x, endTs: Math.min(maxTs, x.startTs + m * 60000) } : x))
                      );
                    }}
                    title="Duración (min)"
                    style={{ width: "36px", padding: "1px 3px", borderRadius: "4px", border: "1px solid #cbd5e1", fontSize: "10.5px", fontWeight: 800, textAlign: "center", color: "#1e3a8a", background: p.locked ? "#e2e8f0" : "#ffffff" }}
                  />
                  <span style={{ fontSize: "10px", color: "#64748b", fontWeight: 700 }}>m</span>
                  {!p.locked && (
                    <button type="button" onClick={() => setPeriods((prev) => prev.filter((x) => x.id !== p.id))} style={{ border: "none", background: "transparent", color: "#dc2626", fontWeight: 900, cursor: "pointer" }}>✕</button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Equipo */}
          <div>
            <div style={{ fontWeight: 900, fontSize: "12px", color: "#1e3a8a", marginBottom: "4px" }}>EQUIPO (Media FC · Zonas de FC)</div>
            {renderTimelineSvg(teamSeries, 190)}
          </div>

          {/* Jugadores (todos o filtrado) */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "8px" }}>
              <span style={{ fontWeight: 900, fontSize: "12px", color: "#0f172a" }}>JUGADORES INDIVIDUALES ({visibleDevices.length})</span>
              <select value={selectedPlayerFilter} onChange={(e) => setSelectedPlayerFilter(e.target.value)} style={{ padding: "4px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "11.5px", fontWeight: 700 }}>
                <option value="ALL">Todos los jugadores ({activeDevices.length})</option>
                {activeDevices.map((d) => {
                  const jug = (jugadores || []).find((j: any) => j.id === d.playerId);
                  return (
                    <option key={d.id} value={d.playerId || d.id}>
                      {jug ? (jug.apodo || jug.nombre) : d.name}
                    </option>
                  );
                })}
              </select>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: "10px" }}>
              {visibleDevices.map((d) => {
                const jug = (jugadores || []).find((j: any) => j.id === d.playerId);
                const fcMax = Number(jug?.fc_max || 190);
                return (
                  <div key={d.id} style={{ background: "#f8fafc", padding: "8px", borderRadius: "8px", border: "1px solid #e2e8f0" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", fontWeight: 800, marginBottom: "4px" }}>
                      <span>{jug ? (jug.apodo || jug.nombre).toUpperCase() : d.name}</span>
                      <span style={{ color: "#64748b" }}>FC Máx: {fcMax} ppm</span>
                    </div>
                    {renderTimelineSvg(d.history, fcMax, d.playerId)}
                  </div>
                );
              })}
            </div>
          </div>
          </>
          )}
        </div>

        <div style={{ padding: "10px 18px", borderTop: "1px solid #e2e8f0", background: "#f8fafc", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12px", fontWeight: 800, color: "#0f172a", cursor: "pointer" }}>
            <input type="checkbox" checked={saveToTests} onChange={(e) => setSaveToTests(e.target.checked)} />
            Guardar también en Tests (Datos físicos del deportista)
          </label>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            style={{ padding: "8px 16px", borderRadius: "8px", border: "none", background: "#16a34a", color: "#ffffff", fontSize: "12.5px", fontWeight: 900, cursor: "pointer" }}
          >
            {isSaving ? "Guardando..." : "💾 Guardar Sesión Analizada en BBDD"}
          </button>
        </div>
      </div>
    </div>
  );
}
