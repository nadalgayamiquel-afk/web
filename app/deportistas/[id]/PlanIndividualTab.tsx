"use client";

import React, { useState, useMemo, useEffect } from "react";
import { normalizeDateStr } from "@/app/lib/playerMatching";

interface PlanRow {
  id: string;
  fecha: string;
  tipoContenido: string;
  contenido: string;
  hecho: boolean;
  comentario: string;
}

interface PlanIndividualTabProps {
  jugador: any;
  gpsRecords: any[];
  bbddRows?: any[];
}

const DEFAULT_FAV_METRICS = [
  "Distancia Total (m)",
  "Dist. 19,8 (m)",
  "HSR Abs (m)",
  "Acc+Dec",
  "Sprints (nº)",
  "Vel. Máx (km/h)",
];

const ALL_METRIC_OPTIONS = [
  "Distancia Total (m)",
  "Dist. 19,8 (m)",
  "HSR Abs (m)",
  "Acc+Dec",
  "Sprints (nº)",
  "Vel. Máx (km/h)",
  "Duración (min)",
  "Distancia / min (m/min)",
  "Player Load",
  "Dist. +24 km/h (m)",
];

function getMetricVal(metricas: any, key: string): number {
  if (!metricas || typeof metricas !== "object") return 0;
  const v = metricas[key];
  if (typeof v === "number") return Math.round(v * 10) / 10;
  if (typeof v === "string") {
    const n = parseFloat(v.replace(",", "."));
    return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
  }
  return 0;
}

export default function PlanIndividualTab({ jugador, gpsRecords = [] }: PlanIndividualTabProps) {
  const [viewMode, setViewMode] = useState<"microciclo" | "mesociclo" | "temporada">("microciclo");
  const [showSubjetivas, setShowSubjetivas] = useState<boolean>(false);
  const [expandedGymDay, setExpandedGymDay] = useState<string | null>(null);
  const [showMetricPicker, setShowMetricPicker] = useState<boolean>(false);

  const [favMetrics, setFavMetrics] = useState<string[]>(() => {
    if (typeof window === "undefined") return DEFAULT_FAV_METRICS.slice(0, 5);
    try {
      const saved = localStorage.getItem(`plan_ind_metrics_${jugador.id}`);
      return saved ? JSON.parse(saved) : DEFAULT_FAV_METRICS.slice(0, 5);
    } catch {
      return DEFAULT_FAV_METRICS.slice(0, 5);
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`plan_ind_metrics_${jugador.id}`, JSON.stringify(favMetrics));
    } catch {}
  }, [favMetrics, jugador.id]);

  // Plan individual tipo Excel
  const [planRows, setPlanRows] = useState<PlanRow[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(`plan_individual_rows_${jugador.id}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`plan_individual_rows_${jugador.id}`, JSON.stringify(planRows));
    } catch {}
  }, [planRows, jugador.id]);

  // Datos de planificación, gym y bienestar desde localStorage
  const [planDays, setPlanDays] = useState<any[]>([]);
  const [gymSessions, setGymSessions] = useState<any[]>([]);
  const [wellnessList, setWellnessList] = useState<any[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const rawPlan = localStorage.getItem("planificacion_dias_v1");
      if (rawPlan) setPlanDays(JSON.parse(rawPlan));
    } catch {}
    try {
      const rawGym = localStorage.getItem("fuerza_sesiones_v1") || localStorage.getItem("gym_sessions_v1");
      if (rawGym) setGymSessions(JSON.parse(rawGym));
    } catch {}
    try {
      const rawW = localStorage.getItem("wellness_cache_v1");
      if (rawW) setWellnessList(JSON.parse(rawW));
    } catch {}
  }, []);

  // Fechas visibles según Microciclo / Mesociclo / Temporada
  const visibleDates = useMemo(() => {
    const today = new Date();
    const daysCount = viewMode === "microciclo" ? 7 : viewMode === "mesociclo" ? 28 : 90;
    const arr: string[] = [];
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      arr.push(d.toISOString().slice(0, 10));
    }
    return arr;
  }, [viewMode]);

  const playerGpsByDate = useMemo(() => {
    const map: Record<string, any[]> = {};
    (gpsRecords || []).forEach((r: any) => {
      if (r.jugador_id !== jugador.id) return;
      const f = normalizeDateStr(r.fecha);
      if (!f) return;
      if (!map[f]) map[f] = [];
      map[f].push(r);
    });
    return map;
  }, [gpsRecords, jugador.id]);

  const playerWellness = useMemo(() => {
    const pName = `${jugador.nombre || ""} ${jugador.apodo || ""}`.toLowerCase();
    return (wellnessList || []).filter((w: any) => {
      const wn = String(w.jugador || w.nombre || "").toLowerCase();
      return wn && (pName.includes(wn) || wn.includes((jugador.apodo || jugador.nombre || "").toLowerCase()));
    });
  }, [wellnessList, jugador]);

  const addPlanRow = () => {
    const today = new Date().toISOString().slice(0, 10);
    setPlanRows((prev) => [
      { id: `pr_${Date.now()}`, fecha: today, tipoContenido: "", contenido: "", hecho: false, comentario: "" },
      ...prev,
    ]);
  };

  const updatePlanRow = (id: string, field: keyof PlanRow, value: any) => {
    setPlanRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const removePlanRow = (id: string) => {
    setPlanRows((prev) => prev.filter((r) => r.id !== id));
  };

  const age = jugador.fecha_nacimiento
    ? Math.floor((Date.now() - new Date(jugador.fecha_nacimiento).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      {/* 1. CABECERA PROFESIONAL DEL JUGADOR + DESPLEGABLE SUBJETIVAS */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
          borderRadius: "14px",
          padding: "16px 20px",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
          boxShadow: "0 8px 20px rgba(15, 23, 42, 0.15)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            {jugador.foto_url ? (
              <img
                src={jugador.foto_url}
                alt={jugador.nombre}
                style={{ width: "60px", height: "60px", borderRadius: "12px", objectFit: "cover", background: "#ffffff", border: "2px solid rgba(255,255,255,0.3)" }}
              />
            ) : (
              <div style={{ width: "60px", height: "60px", borderRadius: "12px", background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "22px", fontWeight: 900 }}>
                {(jugador.apodo || jugador.nombre || "J").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div style={{ fontSize: "18px", fontWeight: 900, letterSpacing: "-0.3px" }}>
                {jugador.nombre} {jugador.apodo ? `(${jugador.apodo})` : ""}
              </div>
              <div style={{ fontSize: "12px", opacity: 0.85, fontWeight: 600 }}>
                {jugador.posicion || "Sin posición"} · {jugador.equipo || "CE Europa"} {age ? `· ${age} años` : ""}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {/* Selector de visión: Microciclo / Mesociclo / Temporada */}
            <div style={{ display: "inline-flex", background: "rgba(255,255,255,0.12)", borderRadius: "8px", padding: "3px" }}>
              {(["microciclo", "mesociclo", "temporada"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  style={{
                    padding: "5px 11px",
                    borderRadius: "6px",
                    border: "none",
                    background: viewMode === m ? "#ffffff" : "transparent",
                    color: viewMode === m ? "#0f172a" : "#e2e8f0",
                    fontSize: "11.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                    textTransform: "capitalize",
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowSubjetivas((v) => !v)}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: "1px solid rgba(255,255,255,0.3)",
                background: showSubjetivas ? "#f59e0b" : "rgba(255,255,255,0.15)",
                color: "#ffffff",
                fontSize: "11.5px",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              🧠 Valoraciones Subjetivas {showSubjetivas ? "▲" : "▼"}
            </button>
          </div>
        </div>

        {showSubjetivas && (
          <div style={{ background: "rgba(255,255,255,0.1)", borderRadius: "10px", padding: "12px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "10px", fontSize: "12px" }}>
            <div><strong>Estado:</strong> {jugador.activo ? "🟢 Disponible" : "🔴 Baja / Inactivo"}</div>
            <div><strong>Peso / Altura:</strong> {jugador.peso || "--"} kg / {jugador.altura || "--"} cm</div>
            <div><strong>Registros Wellness:</strong> {playerWellness.length > 0 ? `${playerWellness.length} recientes` : "Sin registros"}</div>
            <div><strong>Sesiones GPS:</strong> {Object.keys(playerGpsByDate).length} días registrados</div>
          </div>
        )}
      </div>

      {/* 2. CONTEXTO DEL EQUIPO + DISPONIBILIDAD + EVENTOS (ESTILO PLANIFICACIÓN) */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "14px 16px" }}>
        <div style={{ fontSize: "13px", fontWeight: 900, color: "#0f172a", marginBottom: "10px" }}>
          📅 Contexto del Equipo, Disponibilidad y Eventos ({viewMode.toUpperCase()})
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#334155" }}>
                <th style={{ padding: "6px 8px", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>Fecha</th>
                <th style={{ padding: "6px 8px", textAlign: "center", borderBottom: "1px solid #cbd5e1" }}>MD</th>
                <th style={{ padding: "6px 8px", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>Rival / Sesión</th>
                <th style={{ padding: "6px 8px", textAlign: "center", borderBottom: "1px solid #cbd5e1" }}>Disponibilidad</th>
                <th style={{ padding: "6px 8px", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>Comentarios / Eventos</th>
              </tr>
            </thead>
            <tbody>
              {visibleDates.slice(-10).reverse().map((fecha) => {
                const pDay = planDays.find((d: any) => normalizeDateStr(d.fecha) === fecha);
                const hasGps = Boolean(playerGpsByDate[fecha]?.length);
                return (
                  <tr key={fecha} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    <td style={{ padding: "6px 8px", fontWeight: 700, color: "#0f172a" }}>{fecha}</td>
                    <td style={{ padding: "6px 8px", textAlign: "center", fontWeight: 800, color: pDay?.md === "MD" ? "#dc2626" : "#1e3a8a" }}>
                      {pDay?.md || (hasGps ? "GPS" : "-")}
                    </td>
                    <td style={{ padding: "6px 8px", color: "#334155" }}>
                      {pDay?.rival ? `vs ${pDay.rival}` : pDay?.tipo || (hasGps ? "Sesión registrada" : "Sin datos")}
                    </td>
                    <td style={{ padding: "6px 8px", textAlign: "center" }}>
                      <span style={{ padding: "2px 7px", borderRadius: "999px", background: hasGps ? "#dcfce7" : "#f1f5f9", color: hasGps ? "#166534" : "#64748b", fontWeight: 700, fontSize: "10px" }}>
                        {hasGps ? "Participó" : "Pendiente"}
                      </span>
                    </td>
                    <td style={{ padding: "6px 8px", color: "#64748b" }}>{pDay?.comentario || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. CARGA EXTERNA: EJERCICIOS EN CAMPO + 4-6 MÉTRICAS FAVORITAS */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
          <strong style={{ fontSize: "13px", color: "#0f172a" }}>⚡ Carga Externa · Ejercicios en Campo y Métricas Favoritas ({favMetrics.length}/6)</strong>
          <button
            type="button"
            onClick={() => setShowMetricPicker((v) => !v)}
            style={{ padding: "4px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#f8fafc", fontSize: "11px", fontWeight: 700, cursor: "pointer" }}
          >
            ⚙️ Elegir Métricas (4-6)
          </button>
        </div>

        {showMetricPicker && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", padding: "10px", background: "#f8fafc", borderRadius: "8px", marginBottom: "10px", border: "1px solid #e2e8f0" }}>
            {ALL_METRIC_OPTIONS.map((m) => {
              const active = favMetrics.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    if (active && favMetrics.length > 1) setFavMetrics((prev) => prev.filter((x) => x !== m));
                    else if (!active && favMetrics.length < 6) setFavMetrics((prev) => [...prev, m]);
                  }}
                  style={{
                    padding: "4px 9px",
                    borderRadius: "6px",
                    border: active ? "1px solid #2563eb" : "1px solid #cbd5e1",
                    background: active ? "#eff6ff" : "#ffffff",
                    color: active ? "#1e3a8a" : "#64748b",
                    fontSize: "11px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {active ? "✓ " : ""}{m}
                </button>
              );
            })}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#334155" }}>
                <th style={{ padding: "6px 8px", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>Fecha</th>
                <th style={{ padding: "6px 8px", textAlign: "left", borderBottom: "1px solid #cbd5e1" }}>Ejercicios / Tareas</th>
                {favMetrics.map((m) => (
                  <th key={m} style={{ padding: "6px 8px", textAlign: "right", borderBottom: "1px solid #cbd5e1" }}>{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.keys(playerGpsByDate)
                .sort()
                .reverse()
                .slice(0, 10)
                .map((fecha) => {
                  const rows = playerGpsByDate[fecha];
                  const tareas = Array.from(new Set(rows.map((r: any) => String(r.tarea || "").trim()).filter(Boolean)));
                  return (
                    <tr key={fecha} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      <td style={{ padding: "6px 8px", fontWeight: 700 }}>{fecha}</td>
                      <td style={{ padding: "6px 8px", color: "#475569" }}>{tareas.length > 0 ? tareas.join(", ") : "Sesión"}</td>
                      {favMetrics.map((m) => {
                        const sum = rows.reduce((acc: number, r: any) => acc + getMetricVal(r.metricas, m), 0);
                        return (
                          <td key={m} style={{ padding: "6px 8px", textAlign: "right", fontWeight: 700, color: "#0f172a" }}>
                            {Math.round(sum * 10) / 10}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. SESIÓN DE GYM ASIGNADA (DESPLEGABLE) */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "14px 16px" }}>
        <div style={{ fontSize: "13px", fontWeight: 900, color: "#0f172a", marginBottom: "8px" }}>
          🏋️ Sesiones de Gym Asignadas
        </div>
        {gymSessions.length === 0 ? (
          <div style={{ fontSize: "12px", color: "#64748b" }}>No hay sesiones de fuerza asignadas todavía.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            {gymSessions.slice(0, 6).map((gs: any, idx: number) => {
              const key = gs.id || String(idx);
              const isOpen = expandedGymDay === key;
              return (
                <div key={key} style={{ border: "1px solid #e2e8f0", borderRadius: "8px", overflow: "hidden" }}>
                  <button
                    type="button"
                    onClick={() => setExpandedGymDay(isOpen ? null : key)}
                    style={{ width: "100%", padding: "8px 12px", background: "#f8fafc", border: "none", display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer", fontSize: "12px", fontWeight: 700, color: "#0f172a" }}
                  >
                    <span>{gs.fecha || "Sesión"} · {gs.titulo || gs.nombre || "Fuerza"}</span>
                    <span>{isOpen ? "▲ Ocultar" : "▼ Ver sesión"}</span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: "10px 12px", fontSize: "11.5px", color: "#334155", background: "#ffffff" }}>
                      {Array.isArray(gs.ejercicios) && gs.ejercicios.length > 0
                        ? gs.ejercicios.map((ex: any, i: number) => (
                            <div key={i} style={{ padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                              • <strong>{ex.nombre || ex.ejercicio}</strong> — {ex.series || "-"}x{ex.reps || "-"} {ex.carga ? `(${ex.carga})` : ""}
                            </div>
                          ))
                        : gs.descripcion || "Sin ejercicios detallados."}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. PLAN INDIVIDUAL TIPO EXCEL (TEXTO LIBRE) */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
          <strong style={{ fontSize: "13px", color: "#0f172a" }}>📋 Plan Individual (Tipo Excel)</strong>
          <button
            type="button"
            onClick={addPlanRow}
            style={{ padding: "5px 12px", borderRadius: "6px", border: "none", background: "#16a34a", color: "#ffffff", fontSize: "11.5px", fontWeight: 800, cursor: "pointer" }}
          >
            + Añadir Contenido
          </button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "11.5px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#334155" }}>
                <th style={{ padding: "6px 8px", textAlign: "left", border: "1px solid #cbd5e1", width: "115px" }}>Fecha</th>
                <th style={{ padding: "6px 8px", textAlign: "left", border: "1px solid #cbd5e1" }}>Tipo de Contenido</th>
                <th style={{ padding: "6px 8px", textAlign: "left", border: "1px solid #cbd5e1" }}>Contenido</th>
                <th style={{ padding: "6px 8px", textAlign: "center", border: "1px solid #cbd5e1", width: "70px" }}>Hecho</th>
                <th style={{ padding: "6px 8px", textAlign: "left", border: "1px solid #cbd5e1" }}>Comentarios</th>
                <th style={{ padding: "6px 8px", textAlign: "center", border: "1px solid #cbd5e1", width: "40px" }}></th>
              </tr>
            </thead>
            <tbody>
              {planRows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: "14px", textAlign: "center", color: "#64748b", border: "1px solid #e2e8f0" }}>
                    Pulsa «+ Añadir Contenido» para empezar el plan individual de {jugador.apodo || jugador.nombre}.
                  </td>
                </tr>
              ) : (
                planRows.map((row) => (
                  <tr key={row.id} style={{ background: row.hecho ? "#f0fdf4" : "#ffffff" }}>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0" }}>
                      <input type="date" value={row.fecha} onChange={(e) => updatePlanRow(row.id, "fecha", e.target.value)} style={{ width: "100%", border: "none", background: "transparent", fontSize: "11px" }} />
                    </td>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0" }}>
                      <input type="text" placeholder="Ej. Preventivo, Fuerza..." value={row.tipoContenido} onChange={(e) => updatePlanRow(row.id, "tipoContenido", e.target.value)} style={{ width: "100%", border: "none", background: "transparent", fontSize: "11.5px", fontWeight: 700 }} />
                    </td>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0" }}>
                      <input type="text" placeholder="Ej. Nordics 3x6..." value={row.contenido} onChange={(e) => updatePlanRow(row.id, "contenido", e.target.value)} style={{ width: "100%", border: "none", background: "transparent", fontSize: "11.5px" }} />
                    </td>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0", textAlign: "center" }}>
                      <input type="checkbox" checked={row.hecho} onChange={(e) => updatePlanRow(row.id, "hecho", e.target.checked)} />
                    </td>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0" }}>
                      <input type="text" placeholder="Observaciones..." value={row.comentario} onChange={(e) => updatePlanRow(row.id, "comentario", e.target.value)} style={{ width: "100%", border: "none", background: "transparent", fontSize: "11.5px" }} />
                    </td>
                    <td style={{ padding: "4px", border: "1px solid #e2e8f0", textAlign: "center" }}>
                      <button type="button" onClick={() => removePlanRow(row.id)} style={{ border: "none", background: "transparent", color: "#dc2626", cursor: "pointer", fontWeight: 800 }}>✕</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 6. CARGA INTERNA */}
      <div style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", padding: "14px 16px" }}>
        <div style={{ fontSize: "13px", fontWeight: 900, color: "#0f172a", marginBottom: "8px" }}>
          ❤️ Carga Interna (Wellness / RPE / FC)
        </div>
        {playerWellness.length === 0 ? (
          <div style={{ fontSize: "12px", color: "#64748b" }}>Sin registros recientes de Wellness/RPE en caché local.</div>
        ) : (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            {playerWellness.slice(0, 5).map((w: any, i: number) => (
              <div key={i} style={{ padding: "8px 12px", borderRadius: "8px", background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: "11.5px" }}>
                <strong>{w.fecha || "Hoy"}</strong> · Sueño: {w.sueno || "-"} · Fatiga: {w.fatiga || "-"} · RPE: {w.rpe || "-"}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
