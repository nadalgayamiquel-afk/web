"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { getPlayerProfileConfigServer, savePlayerProfileConfigServer } from "@/app/actions";
import { normalizeDateStr } from "@/app/lib/playerMatching";
import { getStoredRivales, findRivalEscudoUrl } from "@/app/lib/rivales";
import { getDisponibilidadInfo } from "@/app/lib/disponibilidad";

interface PlanAccion {
  id: string;
  nombre: string;
  hechoPorDia: Record<string, boolean>;
  comentarioPorDia: Record<string, string>;
}

interface PlanContenido {
  id: string;
  nombre: string;
  acciones: PlanAccion[];
}

interface IndividualPlan {
  id: string;
  nombre: string;
  inicio: string;
  fin: string;
  contenidos: PlanContenido[];
}

interface DayPlanCell {
  tipoContenido: string;
  contenido: string;
  hecho: boolean;
  comentario: string;
  z4Min?: string;
  z5Min?: string;
  comJugador1?: string;
  comJugador2?: string;
  comEquipo?: string;
}

interface PlanIndividualTabProps {
  jugador: any;
  gpsRecords: any[];
  bbddRows?: any[];
  sesionesDia?: any[];
  estadoDiario?: Record<string, string>;
  sheetTareasMap?: Record<string, string[]>;
  fuerzaMatrix?: Record<string, any[]>;
}

const DEFAULT_FAV_METRICS = [
  "Distancia Total (m)",
  "Dist. 19,8 (m)",
  "HSR Abs (m)",
  "Acc+Dec",
  "Sprints (nº)",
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
  const parseNum = (v: any): number => {
    if (typeof v === "number") return Math.round(v * 10) / 10;
    if (typeof v === "string") {
      const n = parseFloat(v.replace(",", "."));
      return Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
    }
    return 0;
  };
  if (metricas[key] !== undefined && metricas[key] !== null && metricas[key] !== "") {
    return parseNum(metricas[key]);
  }
  const aliases: Record<string, string[]> = {
    "Distancia Total (m)": ["Total Distance (m)", "Distance (m)", "Distancia (m)", "Distancia Total"],
    "Dist. 19,8 (m)": ["HSR Abs (m)", "HSR Abs", "Dist. >19.8 km/h (m)", "Dist >19.8 (m)", "Distance >19.8 km/h", "HSR (m)", "Dist. 19.8 (m)"],
    "HSR Abs (m)": ["HSR Abs", "HSR (m)", "Dist. >21 km/h (m)"],
    "Acc+Dec": ["Acc+Dec (+3)", "Acc + Dec", "Acc+Dec >3", "Accelerations + Decelerations"],
    "Sprints (nº)": ["Sprints", "Nº Sprints", "Sprints (+24 km/h)", "Sprint Count"],
    "Vel. Máx (km/h)": ["Max Speed (km/h)", "Vel Max", "Velocidad Máxima (km/h)"],
    "Duración (min)": ["Duration(min)", "Duration (min)", "Tiempo (min)"],
    "Distancia / min (m/min)": ["m/min", "Distance/min", "Dist/min"],
    "Player Load": ["PlayerLoad", "Carga"],
    "Dist. +24 km/h (m)": ["Sprint Distance (m)", "Dist >24 (m)", "Dist. >24 km/h (m)"],
  };
  const candidates = aliases[key] || [];
  for (const c of candidates) {
    if (metricas[c] !== undefined && metricas[c] !== null && metricas[c] !== "") {
      return parseNum(metricas[c]);
    }
  }
  const mKeys = Object.keys(metricas);
  const findKey = (pred: (kLow: string) => boolean) => mKeys.find((k) => pred(k.toLowerCase()));
  let matchedKey: string | undefined;
  if (key.includes("19,8") || key.includes("19.8")) {
    matchedKey = findKey((k) => k.includes("19,8") || k.includes("19.8"));
  } else if (key.toLowerCase().includes("acc+dec")) {
    matchedKey = findKey((k) => (k.includes("acc") && k.includes("dec")) || (k.includes("acel") && k.includes("desacel")));
  } else if (key.toLowerCase().includes("sprint")) {
    matchedKey = findKey((k) => k.includes("sprint") && !k.includes("dist"));
  } else if (key.includes("24")) {
    matchedKey = findKey((k) => k.includes("24") && !k.includes("nº") && !k.includes("count") && (k.includes("dist") || k.includes("sprint") || k.includes("(m)")));
  } else if (key.toLowerCase().includes("vel")) {
    matchedKey = findKey((k) => (k.includes("vel") || k.includes("speed")) && k.includes("max"));
  }
  if (matchedKey && metricas[matchedKey] !== undefined && metricas[matchedKey] !== null && metricas[matchedKey] !== "") {
    return parseNum(metricas[matchedKey]);
  }
  return 0;
}

export default function PlanIndividualTab({ jugador, gpsRecords = [], sesionesDia = [], estadoDiario = {}, sheetTareasMap = {}, fuerzaMatrix = {} }: PlanIndividualTabProps) {
  const toLocalYMD = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const getMondaySunday = () => {
    const now = new Date();
    const day = now.getDay(); // 0=Dom, 1=Lun, ...
    const diffToMon = day === 0 ? -6 : 1 - day;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return { mon: toLocalYMD(mon), sun: toLocalYMD(sun) };
  };

  const [viewMode, setViewMode] = useState<"microciclo" | "mesociclo" | "temporada">("microciclo");
  const [nameDisplayMode, setNameDisplayMode] = useState<"apodo" | "nombre" | "ambos">("ambos");
  const [rangeStart, setRangeStart] = useState<string>(() => getMondaySunday().mon);
  const [rangeEnd, setRangeEnd] = useState<string>(() => getMondaySunday().sun);

  const shiftRange = (dir: -1 | 1) => {
    const s = new Date((rangeStart || toLocalYMD(new Date())) + "T12:00:00");
    const e = new Date((rangeEnd || toLocalYMD(new Date())) + "T12:00:00");
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return;
    const step = viewMode === "microciclo" ? 7 : viewMode === "mesociclo" ? 28 : 90;
    s.setDate(s.getDate() + dir * step);
    e.setDate(e.getDate() + dir * step);
    setRangeStart(toLocalYMD(s));
    setRangeEnd(toLocalYMD(e));
  };

  const applyViewMode = (m: "microciclo" | "mesociclo" | "temporada") => {
    setViewMode(m);
    if (m === "microciclo") {
      const { mon, sun } = getMondaySunday();
      setRangeStart(mon);
      setRangeEnd(sun);
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (m === "mesociclo" ? 27 : 119));
    setRangeStart(start.toISOString().slice(0, 10));
    setRangeEnd(end.toISOString().slice(0, 10));
  };
  const [showSubjetivas, setShowSubjetivas] = useState<boolean>(false);
  const [showMetricPicker, setShowMetricPicker] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);
  const [showTotalCol, setShowTotalCol] = useState<boolean>(true);
  const [expandedGymDates, setExpandedGymDates] = useState<Record<string, boolean>>({});
  const [gymFilterMode, setGymFilterMode] = useState<"all" | "pp">("all");
  const [collapsedContenidos, setCollapsedContenidos] = useState<Record<string, boolean>>({});

  // Secciones plegables (eje Y)
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    contexto: true,
    externa: true,
    gym: true,
    plan: true,
    interna: true,
  });

  const [hiddenRows, setHiddenRows] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem(`plan_ind_hidden_rows_${jugador.id}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`plan_ind_hidden_rows_${jugador.id}`, JSON.stringify(hiddenRows));
    } catch {}
  }, [hiddenRows, jugador.id]);

  const hideRow = (key: string) => setHiddenRows((prev) => ({ ...prev, [key]: true }));
  const hiddenCount = Object.values(hiddenRows).filter(Boolean).length;

  const renderLeftLabel = (rowKey: string, label: string) => (
    <td style={stickyLeftStyle}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2px" }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
        <button
          type="button"
          className="no-print-plan"
          onClick={() => hideRow(rowKey)}
          title={`Ocultar fila ${label}`}
          style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: "9px", cursor: "pointer", padding: "0 2px", lineHeight: 1 }}
        >
          ✕
        </button>
      </div>
    </td>
  );

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  const [favMetrics, setFavMetrics] = useState<string[]>(() => {
    if (typeof window === "undefined") return DEFAULT_FAV_METRICS;
    try {
      const saved = localStorage.getItem(`plan_ind_metrics_${jugador.id}`);
      return saved ? JSON.parse(saved) : DEFAULT_FAV_METRICS;
    } catch {
      return DEFAULT_FAV_METRICS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`plan_ind_metrics_${jugador.id}`, JSON.stringify(favMetrics));
    } catch {}
  }, [favMetrics, jugador.id]);

  // Plan individual por fecha (mapa fecha -> DayPlanCell)
  const [planByDate, setPlanByDate] = useState<Record<string, DayPlanCell>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem(`plan_individual_by_date_${jugador.id}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Planificado estilo "sudoku" (esquina superior derecha en gris) para Carga Externa e Interna
  const [plannedTargets, setPlannedTargets] = useState<Record<string, string>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem(`plan_ind_targets_${jugador.id}`);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(`plan_ind_targets_${jugador.id}`, JSON.stringify(plannedTargets));
    } catch {}
  }, [plannedTargets, jugador.id]);

  const setTargetVal = (cellKey: string, val: string) =>
    setPlannedTargets((prev) => ({ ...prev, [cellKey]: val }));

  useEffect(() => {
    try {
      localStorage.setItem(`plan_individual_by_date_${jugador.id}`, JSON.stringify(planByDate));
    } catch {}
  }, [planByDate, jugador.id]);

  const [plans, setPlans] = useState<IndividualPlan[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(`plan_individual_structured_${jugador.id}`);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const cloudLoadedRef = useRef<boolean>(false);

  useEffect(() => {
    cloudLoadedRef.current = false;
    getPlayerProfileConfigServer(jugador.id)
      .then((cfg: any) => {
        if (cfg && Array.isArray(cfg.individualPlans) && cfg.individualPlans.length > 0) {
          setPlans(cfg.individualPlans);
          try {
            localStorage.setItem(`plan_individual_structured_${jugador.id}`, JSON.stringify(cfg.individualPlans));
          } catch {}
        }
        if (cfg && cfg.plannedTargets && typeof cfg.plannedTargets === "object") {
          setPlannedTargets(cfg.plannedTargets);
          try {
            localStorage.setItem(`plan_ind_targets_${jugador.id}`, JSON.stringify(cfg.plannedTargets));
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => {
        cloudLoadedRef.current = true;
      });
  }, [jugador.id]);

  useEffect(() => {
    try {
      localStorage.setItem(`plan_individual_structured_${jugador.id}`, JSON.stringify(plans));
      localStorage.setItem(`plan_ind_targets_${jugador.id}`, JSON.stringify(plannedTargets));
    } catch {}
    if (!cloudLoadedRef.current) return;
    const t = setTimeout(() => {
      getPlayerProfileConfigServer(jugador.id)
        .then((existing: any) =>
          savePlayerProfileConfigServer(jugador.id, { ...(existing || {}), individualPlans: plans, plannedTargets })
        )
        .catch(() => {});
    }, 800);
    return () => clearTimeout(t);
  }, [plans, plannedTargets, jugador.id]);

  const addPlan = () => {
    setPlans((prev) => [
      ...prev,
      {
        id: `pl_${Date.now()}`,
        nombre: `Plan ${prev.length + 1}`,
        inicio: rangeStart,
        fin: rangeEnd,
        contenidos: [
          {
            id: `ct_${Date.now()}`,
            nombre: "Contenido 1",
            acciones: [{ id: `ac_${Date.now()}`, nombre: "Acción 1", hechoPorDia: {}, comentarioPorDia: {} }],
          },
        ],
      },
    ]);
  };

  const updatePlanField = (planId: string, field: "nombre" | "inicio" | "fin", val: string) =>
    setPlans((prev) => prev.map((p) => (p.id === planId ? { ...p, [field]: val } : p)));

  const removePlan = (planId: string) =>
    setPlans((prev) => prev.filter((p) => p.id !== planId));

  const addContenido = (planId: string) =>
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? {
              ...p,
              contenidos: [
                ...p.contenidos,
                {
                  id: `ct_${Date.now()}`,
                  nombre: `Contenido ${p.contenidos.length + 1}`,
                  acciones: [{ id: `ac_${Date.now()}_1`, nombre: "Acción 1", hechoPorDia: {}, comentarioPorDia: {} }],
                },
              ],
            }
          : p
      )
    );

  const updateContenidoName = (planId: string, contId: string, nombre: string) =>
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? { ...p, contenidos: p.contenidos.map((c) => (c.id === contId ? { ...c, nombre } : c)) }
          : p
      )
    );

  const removeContenido = (planId: string, contId: string) =>
    setPlans((prev) =>
      prev.map((p) => (p.id === planId ? { ...p, contenidos: p.contenidos.filter((c) => c.id !== contId) } : p))
    );

  const addAccion = (planId: string, contId: string) =>
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? {
              ...p,
              contenidos: p.contenidos.map((c) =>
                c.id === contId
                  ? {
                      ...c,
                      acciones: [
                        ...c.acciones,
                        { id: `ac_${Date.now()}`, nombre: `Acción ${c.acciones.length + 1}`, hechoPorDia: {}, comentarioPorDia: {} },
                      ],
                    }
                  : c
              ),
            }
          : p
      )
    );

  const updateAccion = (planId: string, contId: string, accId: string, updater: (a: PlanAccion) => PlanAccion) =>
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? {
              ...p,
              contenidos: p.contenidos.map((c) =>
                c.id === contId ? { ...c, acciones: c.acciones.map((a) => (a.id === accId ? updater(a) : a)) } : c
              ),
            }
          : p
      )
    );

  const removeAccion = (planId: string, contId: string, accId: string) =>
    setPlans((prev) =>
      prev.map((p) =>
        p.id === planId
          ? {
              ...p,
              contenidos: p.contenidos.map((c) =>
                c.id === contId ? { ...c, acciones: c.acciones.filter((a) => a.id !== accId) } : c
              ),
            }
          : p
      )
    );

  const updateDayPlan = (fecha: string, field: keyof DayPlanCell, value: any) => {
    setPlanByDate((prev) => {
      const curr = prev[fecha] || { tipoContenido: "", contenido: "", hecho: false, comentario: "" };
      return { ...prev, [fecha]: { ...curr, [field]: value } };
    });
  };

  const [planDays, setPlanDays] = useState<any[]>([]);
  const [gymSessions, setGymSessions] = useState<any[]>([]);
  const [wellnessList, setWellnessList] = useState<any[]>([]);

  const mergedPlanDays = useMemo(() => {
    const map = new Map<string, any>();
    (planDays || []).forEach((d: any) => {
      const f = normalizeDateStr(d.fecha);
      if (f) map.set(f, d);
    });
    (sesionesDia || []).forEach((d: any) => {
      const f = normalizeDateStr(d.fecha);
      if (f) map.set(f, { ...(map.get(f) || {}), ...d });
    });
    return Array.from(map.values());
  }, [planDays, sesionesDia]);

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

  // Fechas en el eje X (de izquierda a derecha) según tramo elegido
  const visibleDates = useMemo(() => {
    const arr: string[] = [];
    const s = new Date((rangeStart || "2026-12-01") + "T12:00:00");
    const e = new Date((rangeEnd || "2026-12-14") + "T12:00:00");
    if (isNaN(s.getTime()) || isNaN(e.getTime()) || s > e) return [];
    const cur = new Date(s);
    let guard = 0;
    while (cur <= e && guard < 180) {
      arr.push(cur.toISOString().slice(0, 10));
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return arr;
  }, [rangeStart, rangeEnd]);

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

  const playerWellnessByDate = useMemo(() => {
    const map: Record<string, any> = {};
    const pName = `${jugador.nombre || ""} ${jugador.apodo || ""}`.toLowerCase();
    (wellnessList || []).forEach((w: any) => {
      const wn = String(w.jugador || w.nombre || "").toLowerCase();
      if (wn && (pName.includes(wn) || wn.includes((jugador.apodo || jugador.nombre || "").toLowerCase()))) {
        const f = normalizeDateStr(w.fecha);
        if (f) map[f] = w;
      }
    });
    return map;
  }, [wellnessList, jugador]);

  const age = jugador.fecha_nacimiento
    ? Math.floor((Date.now() - new Date(jugador.fecha_nacimiento).getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    : null;

  const stickyLeftStyle: React.CSSProperties = {
    position: "sticky",
    left: 0,
    zIndex: 5,
    background: "#f8fafc",
    borderRight: "2px solid #cbd5e1",
    padding: "3px 4px",
    fontSize: "9.5px",
    fontWeight: 700,
    color: "#334155",
    width: "110px",
    minWidth: "110px",
    maxWidth: "110px",
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };

  const sectionHeaderStyle = (bg: string, color: string): React.CSSProperties => ({
    background: bg,
    color,
    fontWeight: 900,
    fontSize: "10.5px",
    padding: "4px 8px",
    cursor: "pointer",
    userSelect: "none",
    textAlign: "left",
  });

  const dayNames = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      <style>{`@media print { @page { size: landscape; margin: 5mm; } body { zoom: 0.82; -webkit-print-color-adjust: exact; print-color-adjust: exact; } .no-print-plan { display: none !important; } .print-only-plan { display: inline-block !important; } .plan-obs-input::placeholder { color: transparent !important; } .plan-report-input { border: none !important; background: transparent !important; padding: 0 !important; } .plan-report-input::-webkit-calendar-picker-indicator { display: none !important; } }`}</style>
      {/* CABECERA COMPACTA CON FOTO + CONTROLES */}
      <div
        style={{
          background: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
          borderRadius: "10px",
          padding: "10px 14px",
          color: "#ffffff",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {jugador.foto_url ? (
              <img
                src={jugador.foto_url}
                alt={jugador.nombre}
                style={{ width: "42px", height: "42px", borderRadius: "8px", objectFit: "cover", background: "#ffffff" }}
              />
            ) : (
              <div style={{ width: "42px", height: "42px", borderRadius: "8px", background: "rgba(255,255,255,0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "15px", fontWeight: 900 }}>
                {(jugador.apodo || jugador.nombre || "J").slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <div
                onClick={() => setNameDisplayMode((m) => (m === "ambos" ? "apodo" : m === "apodo" ? "nombre" : "ambos"))}
                title="Pulsa para cambiar entre Nombre, Apodo o Ambos"
                style={{ fontSize: "14px", fontWeight: 900, cursor: "pointer" }}
              >
                {nameDisplayMode === "apodo"
                  ? (jugador.apodo || jugador.nombre)
                  : nameDisplayMode === "nombre"
                  ? jugador.nombre
                  : jugador.apodo && jugador.apodo !== jugador.nombre
                  ? `${jugador.nombre} · ${jugador.apodo}`
                  : jugador.nombre}
              </div>
              <div style={{ fontSize: "11px", opacity: 0.85 }}>
                {jugador.posicion || "Sin posición"} · {jugador.equipo || "CE Europa"} {age ? `· ${age} años` : ""}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: "3px", background: "rgba(255,255,255,0.08)", borderRadius: "5px", padding: "2px 5px", fontSize: "9.5px" }}>
              <button
                type="button"
                onClick={() => shiftRange(-1)}
                title="Periodo anterior"
                style={{ border: "none", background: "transparent", color: "#ffffff", fontSize: "10px", cursor: "pointer", padding: "0 3px", fontWeight: 900 }}
              >
                ◀
              </button>
              <input
                type="date"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                style={{ background: "transparent", border: "none", color: "#ffffff", colorScheme: "dark", fontSize: "9.5px", fontWeight: 600, outline: "none", width: "92px" }}
              />
              <span style={{ color: "#ffffff" }}>-</span>
              <input
                type="date"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                style={{ background: "transparent", border: "none", color: "#ffffff", colorScheme: "dark", fontSize: "9.5px", fontWeight: 600, outline: "none", width: "92px" }}
              />
              <button
                type="button"
                onClick={() => shiftRange(1)}
                title="Periodo siguiente"
                style={{ border: "none", background: "transparent", color: "#ffffff", fontSize: "10px", cursor: "pointer", padding: "0 3px", fontWeight: 900 }}
              >
                ▶
              </button>
            </div>
            <div className="no-print-plan" style={{ display: "inline-flex", background: "rgba(255,255,255,0.12)", borderRadius: "6px", padding: "2px" }}>
              {(["microciclo", "mesociclo", "temporada"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => applyViewMode(m)}
                  style={{
                    padding: "3px 9px",
                    borderRadius: "5px",
                    border: "none",
                    background: viewMode === m ? "#ffffff" : "transparent",
                    color: viewMode === m ? "#0f172a" : "#e2e8f0",
                    fontSize: "10.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                    textTransform: "capitalize",
                  }}
                >
                  {m}
                </button>
              ))}
            </div>

            <div className="no-print-plan" style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setShowMoreMenu((v) => !v)}
                style={{
                  padding: "4px 9px",
                  borderRadius: "6px",
                  border: "1px solid rgba(255,255,255,0.25)",
                  background: "rgba(255,255,255,0.15)",
                  color: "#ffffff",
                  fontSize: "12px",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
                title="Opciones y Exportar PDF"
              >
                ⋯
              </button>
              {showMoreMenu && (
                <div
                  style={{
                    position: "absolute",
                    right: 0,
                    top: "100%",
                    marginTop: "4px",
                    background: "#ffffff",
                    color: "#0f172a",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "8px",
                    boxShadow: "0 10px 25px rgba(0,0,0,0.18)",
                    zIndex: 50,
                    minWidth: "200px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                    fontSize: "11px",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      const prevTitle = document.title;
                      const safeName = String(jugador.nombre || jugador.apodo || "Jugador").trim().replace(/\s+/g, "_");
                      const ddmmyyyy = rangeStart ? `${rangeStart.slice(8, 10)}/${rangeStart.slice(5, 7)}/${rangeStart.slice(0, 4)}` : "";
                      document.title = `${safeName}_Plan_Individual_Semana_${ddmmyyyy}`;
                      setTimeout(() => {
                        window.print();
                        setTimeout(() => {
                          document.title = prevTitle;
                        }, 1000);
                      }, 100);
                    }}
                    style={{ padding: "6px 8px", borderRadius: "6px", border: "none", background: "#eff6ff", color: "#1e3a8a", fontWeight: 800, cursor: "pointer", textAlign: "left" }}
                  >
                    📄 Exportar PDF (Horizontal)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMetricPicker((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#0f172a", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                  >
                    ⚙️ Métricas ({favMetrics.length}/6)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSubjetivas((v) => !v);
                      setShowMoreMenu(false);
                    }}
                    style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", background: showSubjetivas ? "#fef3c7" : "#f8fafc", color: "#0f172a", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                  >
                    🧠 Subjetivas {showSubjetivas ? "▲" : "▼"}
                  </button>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", padding: "4px 6px", fontWeight: 700, cursor: "pointer" }}>
                    <input type="checkbox" checked={showTotalCol} onChange={(e) => setShowTotalCol(e.target.checked)} />
                    Σ Mostrar columna Total
                  </label>
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setHiddenRows({});
                        setShowMoreMenu(false);
                      }}
                      style={{ padding: "5px 8px", borderRadius: "6px", border: "1px solid #cbd5e1", background: "#f8fafc", color: "#334155", fontWeight: 700, cursor: "pointer", textAlign: "left" }}
                    >
                      👁️ Mostrar filas ocultas ({hiddenCount})
                    </button>
                  )}
                </div>
              )}
            </div>
            <span className="print-only-plan" style={{ display: "none", fontSize: "11px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.5px", color: "#ffffff" }}>
              {viewMode}
            </span>
          </div>
        </div>

        {showSubjetivas && (
          <div style={{ background: "rgba(255,255,255,0.1)", borderRadius: "8px", padding: "8px 10px", display: "flex", flexWrap: "wrap", gap: "16px", fontSize: "11px" }}>
            <span><strong>Estado:</strong> {jugador.activo ? "🟢 Disponible" : "🔴 Baja"}</span>
            <span><strong>Peso/Alt:</strong> {jugador.peso || "--"}kg / {jugador.altura || "--"}cm</span>
            <span><strong>Wellness:</strong> {Object.keys(playerWellnessByDate).length} registros</span>
            <span><strong>Sesiones GPS:</strong> {Object.keys(playerGpsByDate).length} días</span>
          </div>
        )}

        {showMetricPicker && (
          <div style={{ background: "rgba(255,255,255,0.1)", borderRadius: "8px", padding: "8px", display: "flex", flexWrap: "wrap", gap: "5px" }}>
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
                    padding: "3px 8px",
                    borderRadius: "5px",
                    border: active ? "1px solid #93c5fd" : "1px solid rgba(255,255,255,0.2)",
                    background: active ? "#2563eb" : "transparent",
                    color: "#ffffff",
                    fontSize: "10px",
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
      </div>

      {/* MATRIZ HORIZONTAL ESTILO PLANIFICACIÓN (EJE X = FECHAS, EJE Y = APARTADOS PLEGABLES) */}
      <div style={{ background: "#ffffff", borderRadius: "10px", border: "1px solid #cbd5e1", overflowX: "auto", boxShadow: "0 2px 6px rgba(0,0,0,0.04)" }}>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ background: "#1e3a8a", color: "#ffffff" }}>
              <th style={{ ...stickyLeftStyle, background: "#0f172a", color: "#ffffff", borderBottom: "2px solid #334155" }}>
                APARTADO / DÍA
              </th>
              {visibleDates.map((fecha) => {
                const dt = new Date(fecha + "T12:00:00");
                const dayName = dayNames[dt.getDay()];
                const ddmm = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}`;
                const pDay = mergedPlanDays.find((d: any) => normalizeDateStr(d.fecha) === fecha);
                const isMD = pDay?.md === "MD";
                return (
                  <th
                    key={fecha}
                    style={{
                      padding: "4px 3px",
                      textAlign: "center",
                      fontSize: "10px",
                      fontWeight: 800,
                      minWidth: "105px",
                      width: visibleDates.length <= 10 ? "auto" : "105px",
                      borderRight: "1px solid #334155",
                      borderBottom: "2px solid #334155",
                      background: isMD ? "#991b1b" : "#1e3a8a",
                    }}
                  >
                    <div>{dayName} {ddmm}</div>
                  </th>
                );
              })}
              {showTotalCol && (
                <th style={{ padding: "4px 6px", textAlign: "center", fontSize: "10px", fontWeight: 900, minWidth: "70px", width: "70px", background: "#0f172a", borderBottom: "2px solid #334155" }}>
                  TOTAL
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {/* 1. CONTEXTO DEL EQUIPO */}
            <tr className={!openSections.contexto ? "no-print-plan" : ""} onClick={() => toggleSection("contexto")}>
              <td colSpan={visibleDates.length + 1} style={sectionHeaderStyle("#e2e8f0", "#0f172a")}>
                {openSections.contexto ? "▼" : "▶"} 📅 CONTEXTO DEL EQUIPO, DISPONIBILIDAD Y EVENTOS
              </td>
            </tr>
            {openSections.contexto && (
              <>
                {!hiddenRows["ctx_sesion"] && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    {renderLeftLabel("ctx_sesion", "Sesión")}
                    {visibleDates.map((f) => {
                      const pDay = mergedPlanDays.find((d: any) => normalizeDateStr(d.fecha) === f);
                      const mdLabel = pDay?.md || "-";
                      const isMd = String(mdLabel).toUpperCase() === "MD" || Boolean(pDay?.rival);
                      const escudo = isMd && pDay?.rival ? findRivalEscudoUrl(pDay.rival, getStoredRivales() as any) : null;
                      return (
                        <td key={f} style={{ padding: "3px 4px", fontSize: "10px", textAlign: "center", borderRight: "1px solid #e2e8f0", color: isMd ? "#991b1b" : "#1e3a8a", fontWeight: 800 }}>
                          <div style={{ display: "inline-flex", alignItems: "center", gap: "4px", justifyContent: "center" }}>
                            <span>{mdLabel}</span>
                            {escudo && <img src={escudo} alt={pDay?.rival || "Rival"} title={pDay?.rival || ""} style={{ width: "16px", height: "16px", objectFit: "contain" }} />}
                          </div>
                        </td>
                      );
                    })}
                    {showTotalCol && <td style={{ background: "#f8fafc" }} />}
                  </tr>
                )}
                {!hiddenRows["ctx_disp"] && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    {renderLeftLabel("ctx_disp", "Disponibilidad")}
                    {visibleDates.map((f) => {
                      const rawDisp = (estadoDiario as Record<string, string>)?.[`${jugador.id}_${f}`] || null;
                      const info = rawDisp ? getDisponibilidadInfo(rawDisp) : null;
                      const hasGps = Boolean(playerGpsByDate[f]?.length);
                      const dispBg = info ? info.color : !jugador.activo ? "#fee2e2" : hasGps ? "#dcfce7" : "#f1f5f9";
                      const dispColor = info ? info.textColor : !jugador.activo ? "#991b1b" : hasGps ? "#166534" : "#64748b";
                      const dispText = rawDisp ? String(rawDisp).toUpperCase() : !jugador.activo ? "B" : hasGps ? "D" : "-";
                      return (
                        <td key={f} style={{ padding: "3px 4px", fontSize: "10px", textAlign: "center", borderRight: "1px solid #e2e8f0", background: dispBg, color: dispColor, fontWeight: 800 }}>
                          {dispText}
                        </td>
                      );
                    })}
                    {showTotalCol && <td style={{ background: "#f8fafc" }} />}
                  </tr>
                )}
                {!hiddenRows["ctx_com_eq"] && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                    {renderLeftLabel("ctx_com_eq", "Comentario Eq.")}
                    {visibleDates.map((f) => {
                      const pDay = mergedPlanDays.find((d: any) => normalizeDateStr(d.fecha) === f);
                      let teamCom = pDay?.comentario || "";
                      if (!teamCom && typeof window !== "undefined") {
                        try {
                          const rawCom = localStorage.getItem("comentarios_jugadores_v2");
                          if (rawCom) {
                            const arr = JSON.parse(rawCom);
                            const tMatch = (arr || []).find(
                              (c: any) =>
                                normalizeDateStr(c.fecha) === f &&
                                (c.jugadorId === "TEAM" || c.jugador_id === "TEAM" || c.jugador === "TEAM")
                            );
                            const tTxt = tMatch?.comentario || tMatch?.texto || tMatch?.text;
                            if (tTxt) {
                              const tTipo = tMatch.tipo || tMatch.categoria;
                              teamCom = tTipo ? `${tTipo}: ${tTxt}` : tTxt;
                            }
                          }
                        } catch {}
                      }
                      const rawEq = planByDate[f]?.comEquipo;
                      const isEqCleared = rawEq === "__CLEARED__";
                      const displayEq = isEqCleared ? "" : (rawEq || teamCom);
                      return (
                        <td key={f} style={{ padding: "2px 3px", borderRight: "1px solid #e2e8f0", position: "relative", verticalAlign: "middle" }}>
                          <textarea
                            rows={2}
                            placeholder="-"
                            value={displayEq}
                            onChange={(e) => updateDayPlan(f, "comEquipo", e.target.value === "" ? "__CLEARED__" : e.target.value)}
                            style={{ width: "100%", border: "none", background: "transparent", fontSize: "9px", lineHeight: "1.2", textAlign: "center", outline: "none", color: "#64748b", resize: "none", overflow: "hidden", padding: 0, display: "block" }}
                          />
                          {displayEq && (
                            <button
                              type="button"
                              className="no-print-plan"
                              onClick={() => updateDayPlan(f, "comEquipo", "__CLEARED__")}
                              title="Borrar comentario"
                              style={{ position: "absolute", top: "1px", right: "1px", border: "none", background: "transparent", color: "#94a3b8", fontSize: "8px", cursor: "pointer", padding: 0, lineHeight: 1 }}
                            >
                              ✕
                            </button>
                          )}
                        </td>
                      );
                    })}
                    {showTotalCol && <td style={{ background: "#f8fafc" }} />}
                  </tr>
                )}
                {(["comJugador1", "comJugador2"] as const).map((cKey, idx) =>
                  !hiddenRows[`ctx_${cKey}`] ? (
                    <tr key={cKey} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      {renderLeftLabel(`ctx_${cKey}`, `Comentario ${idx + 1} Jug.`)}
                      {visibleDates.map((f) => {
                        let fallbackCom = "";
                        if (!planByDate[f]?.[cKey] && typeof window !== "undefined") {
                          try {
                            const rawCom = localStorage.getItem("comentarios_jugadores_v2");
                            if (rawCom) {
                              const arr = JSON.parse(rawCom);
                              const matches: Array<{ tipo?: string; comentario: string }> = (arr || [])
                                .filter(
                                  (c: any) =>
                                    normalizeDateStr(c.fecha) === f &&
                                    (c.jugadorId === jugador.id ||
                                      c.jugador_id === jugador.id ||
                                      c.jugador === jugador.apodo ||
                                      c.jugador === jugador.nombre ||
                                      c.jugadorNombre === jugador.apodo ||
                                      c.jugadorNombre === jugador.nombre)
                                )
                                .map((c: any) => ({ tipo: c.tipo || c.categoria, comentario: c.comentario || c.texto || c.text || "" }))
                                .filter((c: any) => Boolean(c.comentario));
                              const wCom = playerWellnessByDate[f]?.comentario || playerWellnessByDate[f]?.observaciones;
                              if (wCom && String(wCom).trim()) {
                                matches.push({ tipo: "WEL", comentario: String(wCom).trim() });
                              }
                              const match = matches[idx];
                              if (match?.comentario) {
                                fallbackCom = match.tipo ? `${match.tipo}: ${match.comentario}` : match.comentario;
                              }
                            }
                          } catch {}
                        }
                        const rawVal = planByDate[f]?.[cKey];
                        const isCleared = rawVal === "__CLEARED__";
                        const displayVal = isCleared ? "" : (rawVal || fallbackCom);
                        return (
                        <td key={f} style={{ padding: "2px 3px", borderRight: "1px solid #e2e8f0", position: "relative", verticalAlign: "middle" }}>
                          <textarea
                            rows={2}
                            placeholder="..."
                            value={displayVal}
                            onChange={(e) => updateDayPlan(f, cKey, e.target.value === "" ? "__CLEARED__" : e.target.value)}
                            style={{ width: "100%", border: "none", background: "transparent", fontSize: "9px", lineHeight: "1.2", textAlign: "center", outline: "none", color: "#334155", resize: "none", overflow: "hidden", padding: 0, display: "block" }}
                          />
                          {displayVal && (
                            <button
                              type="button"
                              className="no-print-plan"
                              onClick={() => updateDayPlan(f, cKey, "__CLEARED__")}
                              title="Borrar comentario"
                              style={{ position: "absolute", top: "1px", right: "1px", border: "none", background: "transparent", color: "#94a3b8", fontSize: "8px", cursor: "pointer", padding: 0, lineHeight: 1 }}
                            >
                              ✕
                            </button>
                          )}
                        </td>
                        );
                      })}
                      {showTotalCol && <td style={{ background: "#f8fafc" }} />}
                    </tr>
                  ) : null
                )}
                {!hiddenRows["ctx_com_semana"] && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                    {renderLeftLabel("ctx_com_semana", "Com. Semana")}
                    <td colSpan={visibleDates.length} style={{ padding: "3px 6px", borderRight: "1px solid #e2e8f0" }}>
                      <textarea
                        rows={2}
                        placeholder="Intención / objetivo de la semana..."
                        value={plannedTargets[`weekCom_${rangeStart}`] || ""}
                        onChange={(e) => setTargetVal(`weekCom_${rangeStart}`, e.target.value)}
                        style={{ width: "100%", border: "none", background: "transparent", fontSize: "10px", lineHeight: "1.3", color: "#0f172a", outline: "none", resize: "none", padding: 0, display: "block" }}
                      />
                    </td>
                    {showTotalCol && <td style={{ background: "#f8fafc" }} />}
                  </tr>
                )}
              </>
            )}

            {/* 2. CARGA EXTERNA */}
            <tr className={!openSections.externa ? "no-print-plan" : ""} onClick={() => toggleSection("externa")}>
              <td colSpan={visibleDates.length + 1} style={sectionHeaderStyle("#dbeafe", "#1e3a8a")}>
                {openSections.externa ? "▼" : "▶"} ⚡ CARGA EXTERNA EN CAMPO
              </td>
            </tr>
            {openSections.externa && (
              <>
                {!hiddenRows["ext_tareas"] && (
                  <tr style={{ borderBottom: "1px solid #e2e8f0" }} title={`Tareas cargadas: ${Object.keys(sheetTareasMap || {}).length}`}>
                    {renderLeftLabel("ext_tareas", "Tareas")}
                    {visibleDates.map((f) => {
                      const rows = playerGpsByDate[f] || [];
                      const normTxt = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
                      const tareasList: string[] = [];
                      const pApodo = normTxt(String(jugador.apodo || ""));
                      const pNombre = normTxt(String(jugador.nombre || ""));
                      Object.entries(sheetTareasMap || {}).forEach(([k, arr]) => {
                        if (!k.startsWith(`${f}_`)) return;
                        const kName = normTxt(k.slice(f.length + 1));
                        if ((pApodo && (kName.includes(pApodo) || pApodo.includes(kName))) || (pNombre && (kName.includes(pNombre) || pNombre.includes(kName)))) {
                          (arr || []).forEach((t) => tareasList.push(t));
                        }
                      });
                      rows.forEach((r: any) => {
                        const direct = String(r.tarea || r.metricas?.Tarea || r.metricas?.tarea || "").trim();
                        if (direct) tareasList.push(direct);
                        const desglose = r.metricas?.tareas_desglose || r.tareas_desglose || r.metricas?.drills || r.tareas;
                        if (Array.isArray(desglose)) {
                          desglose.forEach((d: any) => {
                            const n = String(typeof d === "string" ? d : d?.tarea || d?.nombre || d?.drill || "").trim();
                            if (n) tareasList.push(n);
                          });
                        } else if (desglose && typeof desglose === "object") {
                          Object.keys(desglose).forEach((k) => {
                            if (k.trim()) tareasList.push(k.trim());
                          });
                        }
                      });
                      const tareas = Array.from(
                        new Set(
                          tareasList.filter((t: string) => {
                            const low = t.toLowerCase();
                            return Boolean(t) && low !== "total" && low !== "session" && low !== "sesión" && low !== "full";
                          })
                        )
                      );
                      return (
                        <td key={f} style={{ padding: "6px 4px", fontSize: "9px", lineHeight: "1.3", textAlign: "center", borderRight: "1px solid #e2e8f0", color: "#475569", whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", maxWidth: "105px", verticalAlign: "middle" }}>
                          {tareas.length > 0 ? tareas.join("; ") : "-"}
                        </td>
                      );
                    })}
                    {showTotalCol && <td style={{ background: "#eff6ff" }} />}
                  </tr>
                )}
                {favMetrics.map((m) => {
                  const rowVals = visibleDates.map((f) => {
                    const manualStr = planByDate[f]?.[`gps_${m}`];
                    if (manualStr !== undefined && manualStr !== "") {
                      return parseFloat(String(manualStr).replace(",", ".")) || 0;
                    }
                    const rows = playerGpsByDate[f] || [];
                    return rows.length > 0 ? rows.reduce((acc: number, r: any) => acc + getMetricVal(r.metricas, m), 0) : 0;
                  });
                  const posVals = rowVals.filter((v) => v > 0);
                  const minV = posVals.length > 0 ? Math.min(...posVals) : 0;
                  const maxV = posVals.length > 0 ? Math.max(...posVals) : 0;
                  const totalMetric = rowVals.reduce((a, b) => a + b, 0);
                  if (hiddenRows[`ext_m_${m}`]) return null;
                  return (
                  <tr key={m} style={{ borderBottom: "1px solid #e2e8f0" }}>
                    {renderLeftLabel(`ext_m_${m}`, m)}
                    {visibleDates.map((f, dIdx) => {
                      const val = rowVals[dIdx];
                      const ratio = val > 0 ? (maxV === minV ? 1 : (val - minV) / (maxV - minV)) : 0;
                      const cellBg = val > 0 ? `rgba(59, 130, 246, ${(ratio * 0.45).toFixed(2)})` : "transparent";
                      return (
                        <td key={f} style={{ position: "relative", padding: "10px 4px 3px 4px", fontSize: "10.5px", textAlign: "center", fontWeight: val > 0 ? 700 : 400, color: val > 0 ? "#0f172a" : "#cbd5e1", background: cellBg, borderRight: "1px solid #e2e8f0" }}>
                          <input
                            type="text"
                            placeholder="·"
                            title="Planificado (estilo sudoku)"
                            value={plannedTargets[`${m}_${f}`] || ""}
                            onChange={(e) => setTargetVal(`${m}_${f}`, e.target.value)}
                            style={{ position: "absolute", top: "1px", right: "2px", width: "42px", border: "none", background: "transparent", fontSize: "8px", fontWeight: 700, color: "#94a3b8", textAlign: "right", outline: "none", padding: 0 }}
                          />
                          <input
                            type="text"
                            placeholder="-"
                            value={
                              planByDate[f]?.[`gps_${m}`] !== undefined && planByDate[f]?.[`gps_${m}`] !== ""
                                ? planByDate[f][`gps_${m}`]
                                : val > 0
                                  ? String(Math.round(val * 10) / 10)
                                  : ""
                            }
                            onChange={(e) => updateDayPlan(f, `gps_${m}`, e.target.value)}
                            style={{
                              width: "100%",
                              border: "none",
                              background: "transparent",
                              fontSize: "10.5px",
                              fontWeight: val > 0 ? 700 : 400,
                              color: val > 0 ? "#0f172a" : "#cbd5e1",
                              textAlign: "center",
                              outline: "none",
                              padding: 0,
                            }}
                          />
                        </td>
                      );
                    })}
                    {showTotalCol && (() => {
                      const totalPlanned = visibleDates.reduce((acc, f) => acc + (parseFloat(String(plannedTargets[`${m}_${f}`] || "0").replace(",", ".")) || 0), 0);
                      const manualTotal = plannedTargets[`ext_total_${m}`];
                      return (
                        <td style={{ position: "relative", padding: "10px 4px 3px 4px", fontSize: "10.5px", textAlign: "center", fontWeight: 900, color: "#1e3a8a", background: "#eff6ff" }}>
                          <input
                            type="text"
                            placeholder="·"
                            title="Total planificado (estilo sudoku)"
                            value={manualTotal !== undefined ? manualTotal : (totalPlanned > 0 ? String(Math.round(totalPlanned * 10) / 10) : "")}
                            onChange={(e) => setTargetVal(`ext_total_${m}`, e.target.value)}
                            style={{ position: "absolute", top: "1px", right: "3px", width: "42px", border: "none", background: "transparent", fontSize: "8px", fontWeight: 700, color: "#94a3b8", textAlign: "right", outline: "none", padding: 0 }}
                          />
                          {totalMetric > 0 ? Math.round(totalMetric * 10) / 10 : "-"}
                        </td>
                      );
                    })()}
                  </tr>
                  );
                })}
              </>
            )}

            {/* 3. GIMNASIO */}
            <tr className={!openSections.gym ? "no-print-plan" : ""} onClick={() => toggleSection("gym")}>
              <td colSpan={visibleDates.length + 1} style={sectionHeaderStyle("#dcfce7", "#166534")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <span>{openSections.gym ? "▼" : "▶"} 🏋️ GIMNASIO</span>
                  <div className="no-print-plan" onClick={(e) => e.stopPropagation()} style={{ display: "inline-flex", gap: "4px" }}>
                    <button
                      type="button"
                      onClick={() => setGymFilterMode("all")}
                      style={{
                        padding: "1px 7px",
                        borderRadius: "4px",
                        border: "1px solid #86efac",
                        background: gymFilterMode === "all" ? "#166534" : "#ffffff",
                        color: gymFilterMode === "all" ? "#ffffff" : "#166534",
                        fontSize: "9.5px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Sesión entera
                    </button>
                    <button
                      type="button"
                      onClick={() => setGymFilterMode("pp")}
                      style={{
                        padding: "1px 7px",
                        borderRadius: "4px",
                        border: "1px solid #86efac",
                        background: gymFilterMode === "pp" ? "#166534" : "#ffffff",
                        color: gymFilterMode === "pp" ? "#ffffff" : "#166534",
                        fontSize: "9.5px",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      Solo PP
                    </button>
                  </div>
                </div>
              </td>
            </tr>
            {openSections.gym && !hiddenRows["gym_sesion"] && (
              <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                {renderLeftLabel("gym_sesion", "Sesión Asignada")}
                {visibleDates.map((f) => {
                  const matrixList = fuerzaMatrix?.[`${jugador.id}_${f}`] || fuerzaMatrix?.[f] || [];
                  const gs = matrixList[0] || gymSessions.find((s: any) => normalizeDateStr(s.fecha) === f);
                  const isOpen = Boolean(expandedGymDates[f]);
                  const filteredEjercicios = Array.isArray(gs?.ejercicios)
                    ? gs.ejercicios.filter((ex: any) => gymFilterMode === "all" || typeof ex === "string" || !ex?.bloque || String(ex.bloque).toUpperCase() === "PP")
                    : [];
                  return (
                    <td key={f} style={{ padding: "3px 4px", fontSize: "10px", textAlign: "center", borderRight: "1px solid #e2e8f0", verticalAlign: "top" }}>
                      {gs ? (
                        <div>
                          <button
                            type="button"
                            className={isOpen ? "no-print-plan" : ""}
                            onClick={() => setExpandedGymDates((prev) => ({ ...prev, [f]: !prev[f] }))}
                            style={{ padding: "2px 6px", borderRadius: "4px", border: "1px solid #86efac", background: "#f0fdf4", color: "#166534", fontSize: "9.5px", fontWeight: 700, cursor: "pointer" }}
                          >
                            {gs.titulo || gs.nombre || "Gym"} <span className="no-print-plan">{isOpen ? "▲" : "▼"}</span>
                          </button>
                          {isOpen && (
                            <div style={{ marginTop: "4px", textAlign: "left", fontSize: "8px", lineHeight: "1.2", color: "#334155", background: "#f8fafc", padding: "4px", borderRadius: "4px", whiteSpace: "normal", wordBreak: "break-word", overflowWrap: "anywhere", border: "1px solid #e2e8f0" }}>
                              {filteredEjercicios.length > 0
                                ? filteredEjercicios.map((ex: any, i: number) => {
                                    const rawReps = ex?.reps != null ? String(ex.reps).trim() : "";
                                    const hasReps = rawReps !== "" && rawReps !== "-" && rawReps !== "—";
                                    const repsOrTime = hasReps
                                      ? rawReps
                                      : (ex?.tiempo || ex?.variablesPersonalizadas?.Tiempo || ex?.variables?.Tiempo || "");
                                    return (
                                      <div key={i} style={{ marginBottom: "2px" }}>
                                        • <strong>{typeof ex === "string" ? ex : (ex.nombre || ex.ejercicio || ex.titulo || "Ejercicio")}</strong>
                                        {ex?.series || repsOrTime ? ` (${ex.series || "-"}x${repsOrTime || "-"})` : ""}
                                      </div>
                                    );
                                  })
                                : (Array.isArray(gs.ejercicios) && gs.ejercicios.length > 0 ? "Sin ejercicios PP" : (gs.descripcion || gs.contenido || "Sin detalle"))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: "#cbd5e1" }}>-</span>
                      )}
                    </td>
                  );
                })}
                {showTotalCol && <td style={{ background: "#f0fdf4" }} />}
              </tr>
            )}

            {/* 4. CARGA INTERNA */}
            <tr className={!openSections.interna ? "no-print-plan" : ""} onClick={() => toggleSection("interna")}>
              <td colSpan={visibleDates.length + 1} style={sectionHeaderStyle("#fee2e2", "#991b1b")}>
                {openSections.interna ? "▼" : "▶"} ❤️ CARGA INTERNA
              </td>
            </tr>
            {openSections.interna && (
              <>
                {!hiddenRows["int_wellness"] && (
                <tr style={{ borderBottom: "1px solid #e2e8f0" }}>
                  {renderLeftLabel("int_wellness", "Wellness / RPE")}
                  {visibleDates.map((f) => {
                    const w = playerWellnessByDate[f];
                    return (
                      <td key={f} style={{ padding: "3px 4px", fontSize: "9.5px", textAlign: "center", borderRight: "1px solid #e2e8f0", color: w ? "#0f172a" : "#cbd5e1" }}>
                        {w ? `S:${w.sueno || "-"} F:${w.fatiga || "-"} R:${w.rpe || "-"}` : "-"}
                      </td>
                    );
                  })}
                  {showTotalCol && <td style={{ background: "#fef2f2", textAlign: "center", fontSize: "10px", color: "#991b1b", fontWeight: 700 }}>-</td>}
                </tr>
                )}
                {(["z4Min", "z5Min"] as const).map((zKey) => {
                  if (hiddenRows[`int_${zKey}`]) return null;
                  const totalZ = visibleDates.reduce((acc, f) => acc + (parseFloat(String(planByDate[f]?.[zKey] || "0")) || 0), 0);
                  return (
                    <tr key={zKey} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      {renderLeftLabel(`int_${zKey}`, zKey === "z4Min" ? "Min. Zona 4" : "Min. Zona 5")}
                      {visibleDates.map((f) => (
                        <td key={f} style={{ position: "relative", padding: "10px 2px 2px 2px", borderRight: "1px solid #e2e8f0" }}>
                          <input
                            type="text"
                            placeholder="·"
                            title="Planificado (estilo sudoku)"
                            value={plannedTargets[`${zKey}_${f}`] || ""}
                            onChange={(e) => setTargetVal(`${zKey}_${f}`, e.target.value)}
                            style={{ position: "absolute", top: "1px", right: "2px", width: "36px", border: "none", background: "transparent", fontSize: "8px", fontWeight: 700, color: "#94a3b8", textAlign: "right", outline: "none", padding: 0 }}
                          />
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={planByDate[f]?.[zKey] || ""}
                            onChange={(e) => updateDayPlan(f, zKey, e.target.value)}
                            style={{ width: "100%", border: "none", background: "transparent", fontSize: "10px", fontWeight: 700, textAlign: "center", outline: "none", color: "#0f172a" }}
                          />
                        </td>
                      ))}
                      {showTotalCol && (() => {
                        const totalPlannedZ = visibleDates.reduce((acc, f) => acc + (parseFloat(String(plannedTargets[`${zKey}_${f}`] || "0").replace(",", ".")) || 0), 0);
                        const manualTotalZ = plannedTargets[`int_total_${zKey}`];
                        return (
                          <td style={{ position: "relative", padding: "10px 4px 3px 4px", fontSize: "10.5px", textAlign: "center", fontWeight: 900, color: "#991b1b", background: "#fef2f2" }}>
                            <input
                              type="text"
                              placeholder="·"
                              title="Total planificado (estilo sudoku)"
                              value={manualTotalZ !== undefined ? manualTotalZ : (totalPlannedZ > 0 ? String(Math.round(totalPlannedZ * 10) / 10) : "")}
                              onChange={(e) => setTargetVal(`int_total_${zKey}`, e.target.value)}
                              style={{ position: "absolute", top: "1px", right: "3px", width: "42px", border: "none", background: "transparent", fontSize: "8px", fontWeight: 700, color: "#94a3b8", textAlign: "right", outline: "none", padding: 0 }}
                            />
                            {totalZ > 0 ? `${Math.round(totalZ * 10) / 10} min` : "-"}
                          </td>
                        );
                      })()}
                    </tr>
                  );
                })}
              </>
            )}

            {/* 5. PLAN INDIVIDUAL (ESTRUCTURADO: PLAN > CONTENIDOS > ACCIONES) */}
            <tr className={!openSections.plan ? "no-print-plan" : ""} onClick={() => toggleSection("plan")}>
              <td colSpan={visibleDates.length + 1 + (showTotalCol ? 1 : 0)} style={sectionHeaderStyle("#fef9c3", "#854d0e")}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span>{openSections.plan ? "▼" : "▶"} 📋 PLAN INDIVIDUAL</span>
                  <button
                    type="button"
                    className="no-print-plan"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!openSections.plan) toggleSection("plan");
                      addPlan();
                    }}
                    style={{ padding: "2px 8px", borderRadius: "5px", border: "1px solid #ca8a04", background: "#fef08a", color: "#854d0e", fontSize: "10px", fontWeight: 800, cursor: "pointer" }}
                  >
                    + Nuevo Plan
                  </button>
                </div>
              </td>
            </tr>
            {openSections.plan && (
              <>
                {(() => {
                  const visiblePlans = plans.filter((pl) => (!pl.inicio || !rangeEnd || pl.inicio <= rangeEnd) && (!pl.fin || !rangeStart || pl.fin >= rangeStart));
                  if (plans.length === 0) {
                    return (
                      <tr>
                        <td colSpan={visibleDates.length + 1 + (showTotalCol ? 1 : 0)} style={{ padding: "10px", textAlign: "center", fontSize: "11px", color: "#64748b" }}>
                          Pulsa <strong>+ Nuevo Plan</strong> para crear un plan con contenidos y acciones.
                        </td>
                      </tr>
                    );
                  }
                  if (visiblePlans.length === 0) {
                    return (
                      <tr>
                        <td colSpan={visibleDates.length + 1 + (showTotalCol ? 1 : 0)} style={{ padding: "10px", textAlign: "center", fontSize: "11px", color: "#64748b" }}>
                          No hay planes activos en estas fechas ({rangeStart} - {rangeEnd}).
                        </td>
                      </tr>
                    );
                  }
                  return visiblePlans.map((pl) => (
                    <React.Fragment key={pl.id}>
                      {/* FILA DE PLAN (NOMBRE + INICIO/FIN + +CONTENIDO) */}
                      <tr style={{ background: "#fefce8", borderBottom: "1px solid #fde047" }}>
                        <td colSpan={visibleDates.length + 1 + (showTotalCol ? 1 : 0)} style={{ padding: "4px 8px" }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "8px" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <span style={{ fontSize: "10px", fontWeight: 900, color: "#854d0e" }}>PLAN:</span>
                              <input
                                type="text"
                                className="plan-report-input"
                                value={pl.nombre}
                                onChange={(e) => updatePlanField(pl.id, "nombre", e.target.value)}
                                style={{ border: "1px solid #fde047", borderRadius: "4px", padding: "2px 6px", fontSize: "10.5px", fontWeight: 800, color: "#0f172a", background: "#ffffff", width: "160px" }}
                              />
                              <span style={{ fontSize: "9.5px", color: "#854d0e", fontWeight: 700 }}>Inicio:</span>
                              <input type="date" className="plan-report-input" value={pl.inicio} onChange={(e) => updatePlanField(pl.id, "inicio", e.target.value)} style={{ fontSize: "9.5px", border: "1px solid #fde047", borderRadius: "4px", padding: "1px 4px", background: "#ffffff" }} />
                              <span style={{ fontSize: "9.5px", color: "#854d0e", fontWeight: 700 }}>Fin:</span>
                              <input type="date" className="plan-report-input" value={pl.fin} onChange={(e) => updatePlanField(pl.id, "fin", e.target.value)} style={{ fontSize: "9.5px", border: "1px solid #fde047", borderRadius: "4px", padding: "1px 4px", background: "#ffffff" }} />
                            </div>
                            <div className="no-print-plan" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                              <button type="button" onClick={() => addContenido(pl.id)} style={{ padding: "2px 7px", borderRadius: "4px", border: "1px solid #2563eb", background: "#eff6ff", color: "#1e3a8a", fontSize: "9.5px", fontWeight: 800, cursor: "pointer" }}>
                                + Contenido
                              </button>
                              <button type="button" onClick={() => removePlan(pl.id)} title="Eliminar plan" style={{ border: "none", background: "transparent", color: "#dc2626", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}>
                                ✕
                              </button>
                            </div>
                          </div>
                        </td>
                      </tr>

                      {/* CONTENIDOS DEL PLAN */}
                      {pl.contenidos.map((ct) => {
                        const isCtCollapsed = Boolean(collapsedContenidos[ct.id]);
                        return (
                        <React.Fragment key={ct.id}>
                          <tr className={isCtCollapsed ? "no-print-plan" : ""} style={{ background: "#f8fafc", borderBottom: "1px solid #cbd5e1" }}>
                            <td colSpan={visibleDates.length + 1 + (showTotalCol ? 1 : 0)} style={{ padding: "3px 8px 3px 16px" }}>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "6px" }}>
                                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                  <button
                                    type="button"
                                    className="no-print-plan"
                                    onClick={() => setCollapsedContenidos((prev) => ({ ...prev, [ct.id]: !prev[ct.id] }))}
                                    title={isCtCollapsed ? "Desplegar contenido" : "Plegar contenido"}
                                    style={{ border: "none", background: "transparent", color: "#1e3a8a", fontSize: "10px", fontWeight: 800, cursor: "pointer", padding: "0 2px" }}
                                  >
                                    {isCtCollapsed ? "▶" : "▼"}
                                  </button>
                                  <span style={{ fontSize: "9.5px", fontWeight: 800, color: "#1e3a8a" }}>CONTENIDO:</span>
                                  <input
                                    type="text"
                                    className="plan-report-input"
                                    value={ct.nombre}
                                    onChange={(e) => updateContenidoName(pl.id, ct.id, e.target.value)}
                                    style={{ border: "1px solid #cbd5e1", borderRadius: "4px", padding: "1px 6px", fontSize: "10px", fontWeight: 700, color: "#0f172a", background: "#ffffff", width: "180px" }}
                                  />
                                </div>
                                <div className="no-print-plan" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                  <button type="button" onClick={() => addAccion(pl.id, ct.id)} style={{ padding: "1px 6px", borderRadius: "4px", border: "1px solid #16a34a", background: "#f0fdf4", color: "#166534", fontSize: "9.5px", fontWeight: 800, cursor: "pointer" }}>
                                    + Acción
                                  </button>
                                  <button type="button" onClick={() => removeContenido(pl.id, ct.id)} title="Eliminar contenido" style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: "10px", fontWeight: 800, cursor: "pointer" }}>
                                    ✕
                                  </button>
                                </div>
                              </div>
                            </td>
                          </tr>

                          {/* ACCIONES DEL CONTENIDO (UNA FILA POR ACCIÓN) */}
                          {!isCtCollapsed && ct.acciones.map((ac) => {
                            const totalHecho = visibleDates.reduce((acc, f) => acc + (ac.hechoPorDia[f] ? 1 : 0), 0);
                            return (
                              <tr key={ac.id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                                <td style={stickyLeftStyle}>
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2px" }}>
                                    <input
                                      type="text"
                                      value={ac.nombre}
                                      onChange={(e) => updateAccion(pl.id, ct.id, ac.id, (prev) => ({ ...prev, nombre: e.target.value }))}
                                      style={{ width: "100%", border: "none", background: "transparent", fontSize: "9.5px", fontWeight: 700, color: "#0f172a", outline: "none" }}
                                    />
                                    <button
                                      type="button"
                                      className="no-print-plan"
                                      onClick={() => removeAccion(pl.id, ct.id, ac.id)}
                                      title="Eliminar acción"
                                      style={{ border: "none", background: "transparent", color: "#94a3b8", fontSize: "9px", cursor: "pointer", padding: "0 2px" }}
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </td>
                                {visibleDates.map((f) => {
                                  const inPlanRange = (!pl.inicio || f >= pl.inicio) && (!pl.fin || f <= pl.fin);
                                  if (!inPlanRange) {
                                    return (
                                      <td key={f} style={{ padding: "2px", textAlign: "center", borderRight: "1px solid #e2e8f0", background: "#f8fafc", color: "#cbd5e1", fontSize: "9px" }}>
                                        -
                                      </td>
                                    );
                                  }
                                  const checked = Boolean(ac.hechoPorDia[f]);
                                  const com = ac.comentarioPorDia[f] || "";
                                  return (
                                    <td key={f} style={{ padding: "2px 3px", borderRight: "1px solid #e2e8f0", background: checked ? "#dbeafe" : "#ffffff", verticalAlign: "middle" }}>
                                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "3px" }}>
                                        <input
                                          type="checkbox"
                                          className="no-print-plan"
                                          checked={checked}
                                          onChange={(e) =>
                                            updateAccion(pl.id, ct.id, ac.id, (prev) => ({
                                              ...prev,
                                              hechoPorDia: { ...prev.hechoPorDia, [f]: e.target.checked },
                                            }))
                                          }
                                        />
                                        <input
                                          type="text"
                                          className="plan-obs-input"
                                          placeholder="Obs..."
                                          value={com}
                                          onChange={(e) =>
                                            updateAccion(pl.id, ct.id, ac.id, (prev) => ({
                                              ...prev,
                                              comentarioPorDia: { ...prev.comentarioPorDia, [f]: e.target.value },
                                            }))
                                          }
                                          style={{ width: "100%", border: "none", background: "transparent", fontSize: "9px", color: "#334155", outline: "none", textAlign: "center" }}
                                        />
                                      </div>
                                    </td>
                                  );
                                })}
                                {showTotalCol && (
                                  <td style={{ position: "relative", padding: "10px 4px 3px 4px", fontSize: "10px", textAlign: "center", fontWeight: 800, color: "#166534", background: "#fefce8" }}>
                                    <input
                                      type="text"
                                      placeholder="·"
                                      title="Total planificado (estilo sudoku)"
                                      value={plannedTargets[`plan_total_${ac.id}`] || ""}
                                      onChange={(e) => setTargetVal(`plan_total_${ac.id}`, e.target.value)}
                                      style={{ position: "absolute", top: "1px", right: "2px", width: "36px", border: "none", background: "transparent", fontSize: "8px", fontWeight: 700, color: "#94a3b8", textAlign: "right", outline: "none", padding: 0 }}
                                    />
                                    {totalHecho > 0 ? totalHecho : "-"}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </React.Fragment>
                        );
                      })}
                    </React.Fragment>
                  ));
                })()}
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
