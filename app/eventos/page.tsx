"use client";

import { pruneStaleFutureLocalStorage } from "@/app/lib/cleanStorage";
import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { useClubConfig } from "@/app/lib/useClubConfig";
import { findRivalEscudoUrl } from "@/app/lib/rivales";
import { getActiveJugadores, getEventosBloquesBBDD, saveFullPlanificacionBBDD, saveMinutosJugadorEvento, getMinutosJugadorEventoAll, getPlayerEventsBBDD, savePlayerEventAssignments, saveEventDetailBBDD, getPlayerCommentsBBDD, saveSingleBloqueBBDD, updateSesionDia, upsertSingleRivalBBDD, getSesionesDiaRange, getCalendarioConvocatoriasServer, saveCalendarioConvocatoriasServer } from "../actions";

export type EventoBloque = {
  id: string;
  day_id: string;
  fecha: string;
  slot: number;
  tipo: string;
  hora: string;
  lugar: string;
  duracion: string;
  orientacion: string;
  carga: string;
  comentario: string;
  num_jugadores?: string;
};

export type TipoEventoConfig = {
  codigo: string;
  nombre: string;
  color: string;
  bg: string;
  border: string;
};

export type JugadorItem = {
  id: string;
  nombre: string;
  apodo?: string;
  dorsal?: number | string | null;
  posicion?: string;
  foto_url?: string;
};

export type EventoItem = {
  id: string;
  titulo: string;
  nombreCompleto: string;
  tipoCat: string;
  codigo: string;
  fecha: string; // 'YYYY-MM-DD'
  horaInicio: string; // 'HH:MM'
  duracionMin: number;
  lugar: string;
  orientacion?: string;
  carga?: string;
  comentario?: string;
  slotIdx: number;
  dayId: string;
};

export type PlayerEventMinuteData = {
  minutos: number;
  comentario: string;
  tipo: string;
  titularidad?: "T" | "S";
};

const DEFAULT_JUGADORES: JugadorItem[] = [
  { id: "j1", nombre: "Álex Rubio", dorsal: 4, posicion: "Central", foto_url: "" },
  { id: "j2", nombre: "Marc Fernández", dorsal: 7, posicion: "Extremo", foto_url: "" },
  { id: "j3", nombre: "Pau Gasol", dorsal: 16, posicion: "Pívot", foto_url: "" },
  { id: "j4", nombre: "Sergi Llull", dorsal: 23, posicion: "Base", foto_url: "" },
  { id: "j5", nombre: "Ricky Rubio", dorsal: 9, posicion: "Base", foto_url: "" },
  { id: "j6", nombre: "Willy Hernangómez", dorsal: 14, posicion: "Pívot", foto_url: "" },
  { id: "j7", nombre: "Juancho Hernangómez", dorsal: 41, posicion: "Alero", foto_url: "" },
  { id: "j8", nombre: "Usman Garuba", dorsal: 17, posicion: "Ala-Pívot", foto_url: "" },
];

const DEFAULT_TIPOS_EVENTO_CONFIG: TipoEventoConfig[] = [
  { codigo: "E", nombre: "Entrenamiento", color: "#ffffff", bg: "#1e3a8a", border: "#172554" },
  { codigo: "Co", nombre: "Coadyuvante", color: "#713f12", bg: "#fde047", border: "#eab308" },
  { codigo: "Op", nombre: "Campo", color: "#1e3a8a", bg: "#93c5fd", border: "#60a5fa" },
  { codigo: "Pa", nombre: "Partido", color: "#881337", bg: "#fecdd3", border: "#fda4af" },
  { codigo: "PAL", nombre: "Partido Local", color: "#ffffff", bg: "#dc2626", border: "#b91c1c" },
  { codigo: "PAV", nombre: "Partido Visitante", color: "#ffffff", bg: "#dc2626", border: "#b91c1c" },
  { codigo: "PL", nombre: "Partido Local", color: "#ffffff", bg: "#dc2626", border: "#b91c1c" },
  { codigo: "PV", nombre: "Partido Visitante", color: "#ffffff", bg: "#dc2626", border: "#b91c1c" },
  { codigo: "Vi", nombre: "Viaje", color: "#ffffff", bg: "#475569", border: "#334155" },
  { codigo: "VD", nombre: "Video", color: "#713f12", bg: "#fef08a", border: "#fde047" },
  { codigo: "Red", nombre: "Readaptación", color: "#713f12", bg: "#fef9c3", border: "#fef08a" },
  { codigo: "Ot", nombre: "Otros", color: "#1e293b", bg: "#e2e8f0", border: "#cbd5e1" },
  { codigo: "Va", nombre: "Valoraciones", color: "#581c87", bg: "#f3e8ff", border: "#d8b4fe" },
  { codigo: "Cop", nombre: "Coadyuvante Opcional", color: "#ffffff", bg: "#d97706", border: "#b45309" },
  { codigo: "Oop", nombre: "Campo Opcional", color: "#ffffff", bg: "#1e40af", border: "#1e3a8a" },
  { codigo: "PaAm", nombre: "Partido Amistoso", color: "#881337", bg: "#ffe4e6", border: "#fca5a5" },
];

const FILTER_CATEGORIES = [
  { id: "entrenamiento", label: "Entrenamientos Campo", icon: "⚽" },
  { id: "gimnasio", label: "Gimnasio / Fuerza", icon: "🏋️" },
  { id: "partido", label: "Partidos Oficiales", icon: "🏆" },
  { id: "charla", label: "Charla / Vídeo", icon: "📹" },
  { id: "readaptacion", label: "Readaptación", icon: "🏥" },
  { id: "viaje", label: "Viaje / Desplazamiento", icon: "🚌" },
];

// 6 TIPOS DE COMENTARIOS EXACTOS DE PLANIFICACIÓN
const TIPOS_COMENTARIOS_PLANIF = [
  { id: "FIS", label: "FIS · Fisioterapia", color: "#dc2626", bg: "#fef2f2" },
  { id: "CON", label: "CON · Condicional", color: "#d97706", bg: "#fffbeb" },
  { id: "TEC", label: "TEC · Técnico", color: "#2563eb", bg: "#eff6ff" },
  { id: "PSI", label: "PSI · Psicológico", color: "#7c3aed", bg: "#f5f3ff" },
  { id: "WEL", label: "WEL · Wellness", color: "#059669", bg: "#ecfdf5" },
  { id: "OTR", label: "OTR · Otros", color: "#475569", bg: "#f8fafc" },
];

const TIPOS_FALLBACK: Record<string, { label: string; bg: string; border: string; color: string; icon: string }> = {
  entrenamiento: { label: "Entrenamiento Campo", bg: "#e0f2fe", border: "#0284c7", color: "#0369a1", icon: "⚽" },
  gimnasio: { label: "Fuerza / Gimnasio", bg: "#ffedd5", border: "#f97316", color: "#c2410c", icon: "🏋️" },
  partido: { label: "Partido Oficial", bg: "#fef2f2", border: "#ef4444", color: "#b91c1c", icon: "🏆" },
  charla: { label: "Charla / Vídeo", bg: "#f3e8ff", border: "#a855f7", color: "#7e22ce", icon: "📹" },
  readaptacion: { label: "Readaptación", bg: "#ccfbf1", border: "#14b8a6", color: "#0f766e", icon: "🏥" },
  viaje: { label: "Viaje / Desplazamiento", bg: "#fef9c3", border: "#eab308", color: "#a16207", icon: "🚌" },
  otro: { label: "Otro Evento", bg: "#f1f5f9", border: "#64748b", color: "#334155", icon: "📌" },
};

function simplifyPosicion(pos?: string): string {
  if (!pos) return "";
  let clean = pos.trim();

  if (/central/i.test(clean)) return "Central";
  if (/extremo/i.test(clean)) return "Extremo";
  if (/lateral/i.test(clean)) return "Lateral";
  if (/interior/i.test(clean)) return "Interior";
  if (/pivote|medio|centrocampista/i.test(clean)) return "Centrocampista";
  if (/delantero|ariete/i.test(clean)) return "Delantero";
  if (/portero|guardameta/i.test(clean)) return "Portero";

  clean = clean
    .replace(/derech[oa]s?/gi, "")
    .replace(/izquierd[oa]s?/gi, "")
    .replace(/\b[DI]\b/gi, "")
    .trim();

  return clean || pos;
}

function getTipoIcon(codigo: string): string {
  const c = (codigo || "").trim().toUpperCase();
  if (["PA", "PAL", "PAV", "PL", "PV", "PAAM", "PARTIDO"].includes(c)) return "🏆";
  if (["GIM", "GIMNASIO", "FUERZA", "FUE"].includes(c)) return "🏋️";
  if (["CO", "CO1", "CO2", "OP", "OOP", "ENTRENAMIENTO"].includes(c)) return "⚽";
  if (["VD", "VID", "CHARLA", "VIDEO"].includes(c)) return "📹";
  if (["RED", "REA", "READAPTACION", "FISIO"].includes(c)) return "🏥";
  if (["VI", "VIA", "VIAJE"].includes(c)) return "🚌";
  return "📌";
}

function getTipoCategoria(codigo: string): string {
  if (!codigo) return "otro";
  const c = codigo.trim().toUpperCase();
  if (["PA", "PAL", "PAV", "PL", "PV", "PAAM", "PARTIDO"].includes(c)) return "partido";
  if (["GIM", "GIMNASIO", "FUERZA", "FUE"].includes(c)) return "gimnasio";
  if (["CO", "CO1", "CO2", "OP", "OOP", "ENTRENAMIENTO"].includes(c)) return "entrenamiento";
  if (["VD", "VID", "CHARLA", "VIDEO"].includes(c)) return "charla";
  if (["RED", "REA", "READAPTACION", "FISIO"].includes(c)) return "readaptacion";
  if (["VI", "VIA", "VIAJE"].includes(c)) return "viaje";
  return "entrenamiento";
}

function getNombreCompletoEvento(code: string, tiposConfigList: TipoEventoConfig[] = []): string {
  if (!code) return "Evento";
  const cleanCode = code.trim().toLowerCase();

  const matched = tiposConfigList.find((t) => t.codigo.toLowerCase() === cleanCode || cleanCode.startsWith(t.codigo.toLowerCase()));
  if (matched && matched.nombre) {
    let name = matched.nombre.replace(/\s*\([^)]*\)/g, "").trim();
    name = name.replace(/optimizador\s*opcional/gi, "Campo Opcional").replace(/optimizador/gi, "Campo");
    return name;
  }

  if (cleanCode.startsWith("co")) return "Coadyuvante";
  if (cleanCode === "oop" || cleanCode.startsWith("oop")) return "Campo Opcional";
  if (cleanCode.startsWith("op")) return "Campo";
  if (cleanCode.startsWith("pa") || cleanCode === "pl" || cleanCode === "pv") return "Partido";
  if (cleanCode.startsWith("gim")) return "Fuerza / Gimnasio";
  if (cleanCode.startsWith("vd") || cleanCode.startsWith("vid")) return "Video";
  if (cleanCode.startsWith("red") || cleanCode.startsWith("rea")) return "Readaptación";
  if (cleanCode.startsWith("vi")) return "Viaje";
  if (cleanCode.startsWith("va")) return "Valoraciones";
  return code;
}

function timeToMinutesFromStart(horaStr: string): number {
  if (!horaStr || !horaStr.includes(":")) return 120;
  const [h, m] = horaStr.split(":").map(Number);
  const totalMins = h * 60 + (m || 0);
  const startMins = 8 * 60;
  return Math.max(0, totalMins - startMins);
}

function getHoraFinStr(horaInicioStr: string, duracionMin: number): string {
  if (!horaInicioStr || !horaInicioStr.includes(":")) return "";
  const [h, m] = horaInicioStr.split(":").map(Number);
  const endTotalMins = h * 60 + (m || 0) + (duracionMin || 60);
  const endH = Math.floor(endTotalMins / 60) % 24;
  const endM = endTotalMins % 60;
  return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
}

function getConvocatoriaTime(timeStr?: string, offsetMins: number = 30): string {
  if (!timeStr || !timeStr.includes(":")) return "";
  const parts = timeStr.trim().split(":");
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h)) return "";
  const mins = isNaN(m) ? 0 : m;
  let total = h * 60 + mins - (offsetMins ?? 30);
  while (total < 0) total += 24 * 60;
  const newH = Math.floor(total / 60) % 24;
  const newM = total % 60;
  return `${String(newH).padStart(2, "0")}:${String(newM).padStart(2, "0")}`;
}

const DEFAULT_INITIAL_MAP: Record<string, EventoBloque> = {};

const HOUR_SLOTS = [
  "08:00", "09:00", "10:00", "11:00", "12:00", "13:00",
  "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00"
];
const HOUR_HEIGHT = 60;

function toggleVideoTag(currentVal: string, tag: string): string {
  const upper = (currentVal || "").toUpperCase().trim();
  const tagsOrder = ["ABP", "RIVAL", "PROPIO", "INDIVIDUAL"];
  let activeTags = tagsOrder.filter((t) => new RegExp(`\\b${t}\\b`, "i").test(upper));

  if (activeTags.includes(tag)) {
    activeTags = activeTags.filter((t) => t !== tag);
  } else {
    activeTags = [...activeTags, tag];
    activeTags.sort((a, b) => tagsOrder.indexOf(a) - tagsOrder.indexOf(b));
  }

  if (activeTags.length === 0) return "";
  if (activeTags.length === 1) return activeTags[0];
  if (activeTags.length === 2) return `${activeTags[0]} Y ${activeTags[1]}`;
  return activeTags.join(", ");
}

export default function EventosCalendarPage() {
  const clubConfig = useClubConfig();
  const [viewMode, setViewMode] = useState<"dia" | "microciclo" | "mesociclo" | "cronograma">("microciclo");
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    return new Date().toISOString().split("T")[0];
  });
  
  // FILTRO MULTISELECCIÓN DE TIPOS DE EVENTOS
  const [selectedFilterTipos, setSelectedFilterTipos] = useState<string[]>([]);
  const [showFilterDropdown, setShowFilterDropdown] = useState<boolean>(false);
  const filterDropdownRef = useRef<HTMLDivElement>(null);

  // FILTRO OCULTAR READAPTACIONES
  const [hideReadaptaciones, setHideReadaptaciones] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      try {
        return localStorage.getItem("hide_readaptaciones") === "true";
      } catch (e) {
        return false;
      }
    }
    return false;
  });

  const handleToggleHideReadaptaciones = () => {
    setHideReadaptaciones((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("hide_readaptaciones", String(next));
        } catch (e) {}
      }
      return next;
    });
  };

  // OPCIÓN DE FILA DE CONVOCATORIA (30 MIN ANTES DEL PRIMER EVENTO O HORA FIJADA POR DÍA)
  const [showConvocatoriaRow, setShowConvocatoriaRow] = useState<boolean>(true);
  const [convocatoriaOffsetMins, setConvocatoriaOffsetMins] = useState<number>(30);
  const [customConvocatorias, setCustomConvocatorias] = useState<Record<string, string>>({});
  const [defaultConvocatoriaTime, setDefaultConvocatoriaTime] = useState<string>("09:30");
  const [convocatoriaModalDay, setConvocatoriaModalDay] = useState<{
    dateStr: string;
    dayName: string;
    firstSessionHora?: string;
    autoTime: string;
    isCustom: boolean;
  } | null>(null);
  const [convocatoriaInputVal, setConvocatoriaInputVal] = useState<string>("");
  const [convocatoriaSaveFeedback, setConvocatoriaSaveFeedback] = useState<string | null>(null);

  const persistConvocatorias = useCallback(
    (
      nextCustom: Record<string, string>,
      nextShow: boolean,
      nextOffset: number,
      nextDefaultTime: string
    ) => {
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("custom_convocatorias_v1", JSON.stringify(nextCustom));
          localStorage.setItem("show_convocatoria_row", String(nextShow));
          localStorage.setItem("convocatoria_offset_mins", String(nextOffset));
          localStorage.setItem("default_convocatoria_time_v1", nextDefaultTime);
        } catch (e) {}
      }
      saveCalendarioConvocatoriasServer({
        customConvocatorias: nextCustom,
        showConvocatoriaRow: nextShow,
        convocatoriaOffsetMins: nextOffset,
        defaultConvocatoriaTime: nextDefaultTime,
      }).catch((err) => {
        console.warn("No se pudo sincronizar convocatorias en servidor:", err);
      });
    },
    []
  );

  // Cargar convocatorias desde localStorage + Supabase al montar (sin desajustes SSR)
  useEffect(() => {
    let localCustom: Record<string, string> = {};
    let localShow = true;
    let localOffset = 30;
    let localDefault = "09:30";

    if (typeof window !== "undefined") {
      try {
        const sRow = localStorage.getItem("show_convocatoria_row");
        if (sRow !== null) localShow = sRow === "true";
        const sOff = localStorage.getItem("convocatoria_offset_mins");
        if (sOff && !isNaN(Number(sOff))) localOffset = Number(sOff);
        const sCust = localStorage.getItem("custom_convocatorias_v1");
        if (sCust) {
          const parsed = JSON.parse(sCust);
          if (parsed && typeof parsed === "object") localCustom = parsed;
        }
        const sDef = localStorage.getItem("default_convocatoria_time_v1");
        if (sDef && sDef.trim()) localDefault = sDef.trim();
      } catch (e) {}
    }

    setShowConvocatoriaRow(localShow);
    setConvocatoriaOffsetMins(localOffset);
    setCustomConvocatorias(localCustom);
    setDefaultConvocatoriaTime(localDefault);

    getCalendarioConvocatoriasServer()
      .then((serverCfg) => {
        if (!serverCfg) {
          // Si hay datos locales previos que aún no estaban en Supabase, subirlos automáticamente
          if (Object.keys(localCustom).length > 0 || localOffset !== 30 || !localShow) {
            saveCalendarioConvocatoriasServer({
              customConvocatorias: localCustom,
              showConvocatoriaRow: localShow,
              convocatoriaOffsetMins: localOffset,
              defaultConvocatoriaTime: localDefault,
            }).catch(() => {});
          }
          return;
        }
        const mergedCustom = {
          ...localCustom,
          ...(serverCfg.customConvocatorias || {}),
        };
        const mergedShow =
          typeof serverCfg.showConvocatoriaRow === "boolean"
            ? serverCfg.showConvocatoriaRow
            : localShow;
        const mergedOffset =
          typeof serverCfg.convocatoriaOffsetMins === "number"
            ? serverCfg.convocatoriaOffsetMins
            : localOffset;
        const mergedDefault = serverCfg.defaultConvocatoriaTime || localDefault;

        setCustomConvocatorias(mergedCustom);
        setShowConvocatoriaRow(mergedShow);
        setConvocatoriaOffsetMins(mergedOffset);
        setDefaultConvocatoriaTime(mergedDefault);

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem("custom_convocatorias_v1", JSON.stringify(mergedCustom));
            localStorage.setItem("show_convocatoria_row", String(mergedShow));
            localStorage.setItem("convocatoria_offset_mins", String(mergedOffset));
            localStorage.setItem("default_convocatoria_time_v1", mergedDefault);
          } catch (e) {}
        }
      })
      .catch((err) => {
        console.warn("Error cargando convocatorias desde servidor:", err);
      });
  }, []);

  const handleToggleConvocatoriaRow = () => {
    setShowConvocatoriaRow((prev) => {
      const next = !prev;
      persistConvocatorias(customConvocatorias, next, convocatoriaOffsetMins, defaultConvocatoriaTime);
      return next;
    });
  };

  const handleChangeConvocatoriaOffset = (mins: number) => {
    setConvocatoriaOffsetMins(mins);
    persistConvocatorias(customConvocatorias, showConvocatoriaRow, mins, defaultConvocatoriaTime);
  };

  const handleSetCustomConvocatoria = (
    dateStr: string,
    timeVal: string,
    overrideOffset?: number
  ) => {
    const clean = timeVal.trim();
    const nextCustom = { ...customConvocatorias };
    if (clean === "") {
      delete nextCustom[dateStr];
    } else {
      nextCustom[dateStr] = clean;
    }
    const nextDefault =
      clean && clean !== "__NONE__" ? clean : defaultConvocatoriaTime;
    const nextOffset = overrideOffset !== undefined ? overrideOffset : convocatoriaOffsetMins;

    setCustomConvocatorias(nextCustom);
    if (nextDefault !== defaultConvocatoriaTime) setDefaultConvocatoriaTime(nextDefault);
    if (overrideOffset !== undefined) setConvocatoriaOffsetMins(overrideOffset);

    persistConvocatorias(nextCustom, showConvocatoriaRow, nextOffset, nextDefault);
  };

  const handleApplyConvocatoriaToWeek = (
    dates: string[],
    timeVal: string
  ) => {
    const clean = timeVal.trim();
    if (!clean) return;
    const nextCustom = { ...customConvocatorias };
    dates.forEach((dStr) => {
      nextCustom[dStr] = clean;
    });
    const nextDefault = clean !== "__NONE__" ? clean : defaultConvocatoriaTime;
    setCustomConvocatorias(nextCustom);
    setDefaultConvocatoriaTime(nextDefault);
    persistConvocatorias(nextCustom, showConvocatoriaRow, convocatoriaOffsetMins, nextDefault);
  };

  const resolveConvocatoriaForDate = useCallback(
    (dateStr: string, dayEventsList: EventoItem[]) => {
      const firstSession =
        dayEventsList.find((e) => e.horaInicio && !/convocatoria/i.test(e.codigo + " " + e.nombreCompleto)) ||
        dayEventsList.find((e) => e.horaInicio);
      const autoTime = firstSession ? getConvocatoriaTime(firstSession.horaInicio, convocatoriaOffsetMins) : "";
      const rawCustom = customConvocatorias[dateStr];
      if (rawCustom === "__NONE__") {
        return {
          displayTime: "",
          isCustom: true,
          isHidden: true,
          autoTime,
          firstSessionHora: firstSession?.horaInicio,
        };
      }
      if (rawCustom && rawCustom.trim() !== "") {
        return {
          displayTime: rawCustom.trim(),
          isCustom: true,
          isHidden: false,
          autoTime,
          firstSessionHora: firstSession?.horaInicio,
        };
      }
      return {
        displayTime: autoTime,
        isCustom: false,
        isHidden: false,
        autoTime,
        firstSessionHora: firstSession?.horaInicio,
      };
    },
    [customConvocatorias, convocatoriaOffsetMins]
  );

  const openConvocatoriaModal = (
    dateStr: string,
    dayName: string,
    dayEventsList: EventoItem[]
  ) => {
    const info = resolveConvocatoriaForDate(dateStr, dayEventsList);
    setConvocatoriaInputVal(info.displayTime || info.autoTime || defaultConvocatoriaTime || "09:30");
    setConvocatoriaSaveFeedback(null);
    setConvocatoriaModalDay({
      dateStr,
      dayName,
      firstSessionHora: info.firstSessionHora,
      autoTime: info.autoTime,
      isCustom: info.isCustom,
    });
  };

  // FILTRO INDIVIDUAL DE JUGADOR
  const [selectedJugadorId, setSelectedJugadorId] = useState<string>("");
  const [showPlayerDropdown, setShowPlayerDropdown] = useState<boolean>(false);
  const [playerSearchQuery, setPlayerSearchQuery] = useState<string>("");
  const playerDropdownRef = useRef<HTMLDivElement>(null);

  // ESTADO EXPORTACIÓN PDF Y OBSERVACIONES
  const [showPdfModal, setShowPdfModal] = useState<boolean>(false);
  const [pdfComment, setPdfComment] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        return localStorage.getItem("programacio_obs_v1") || "";
      } catch (e) {
        return "";
      }
    }
    return "";
  });

  // RIVAL EDITABLE DE LA SEMANA
  const [customRivalByDate, setCustomRivalByDate] = useState<Record<string, string>>({});
  const [dbDays, setDbDays] = useState<any[]>([]);
  const [customRival, setCustomRival] = useState<string>("");
  
  const [activeTeam, setActiveTeam] = useState<string>("CE Europa");

  useEffect(() => {
    try {
      const savedTeam = localStorage.getItem("active_team");
      if (savedTeam) {
        setActiveTeam(savedTeam);
      } else {
        const seasonsRaw = localStorage.getItem("active_seasons");
        if (seasonsRaw) {
          const s = JSON.parse(seasonsRaw);
          if (s.includes("2025/26")) setActiveTeam("AE Prat");
          if (s.includes("2026/27")) setActiveTeam("CE Europa");
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    const handleSync = () => {
      const savedTeam = localStorage.getItem("active_team");
      if (savedTeam && savedTeam !== activeTeam) {
        setActiveTeam(savedTeam);
      }
    };
    window.addEventListener("storage", handleSync);
    window.addEventListener("focus", handleSync);
    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("focus", handleSync);
    };
  }, [activeTeam]);

  const isPlayerOfTeam = (j: any, teamName: string) => {
    if (!j) return false;
    const eq = (j.equipo || "").trim().toLowerCase();
    const temp = (j.temporada || "").trim().toLowerCase();
    if (teamName === "AE Prat" || teamName === "2025/26") {
      return eq.includes("prat") || temp.includes("25/26") || temp.includes("2025/26");
    }
    if (teamName === "CE Europa" || teamName === "2026/27") {
      return eq.includes("europa") || temp.includes("26/27") || temp.includes("2026/27");
    }
    if (teamName === "CE Manresa") {
      return eq.includes("manresa") || temp.includes("26/27") || temp.includes("2026/27");
    }
    return eq === teamName.trim().toLowerCase();
  };

  const [allPlayersDB, setAllPlayersDB] = useState<any[]>([]);

  const jugadoresList = useMemo(() => {
    if (!allPlayersDB || allPlayersDB.length === 0) return [];
    const filtered = allPlayersDB.filter((j) => isPlayerOfTeam(j, activeTeam));
    return filtered.map((j: any) => ({
      id: String(j.id),
      nombre: j.nombre || j.apodo || "Jugador",
      apodo: j.apodo,
      dorsal: j.dorsal !== undefined && j.dorsal !== null ? j.dorsal : j.cor_id,
      posicion: simplifyPosicion(j.posicion),
      foto_url: j.foto_url || j.foto || "",
    }));
  }, [allPlayersDB, activeTeam]);
  const [playerEventsMap, setPlayerEventsMap] = useState<Record<string, string>>({});
  const [eventosMap, setEventosMap] = useState<Record<string, EventoBloque>>({});
  const [dayIdToFecha, setDayIdToFecha] = useState<Record<string, string>>({});
  const [tiposConfigList, setTiposConfigList] = useState<TipoEventoConfig[]>(DEFAULT_TIPOS_EVENTO_CONFIG);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  
  // ESTADO PARA EDICIÓN DE EVENTO, CONVOCATORIA Y MINUTOS/OBSERVACIONES INDIVIDUALES
  const [selectedEventDetail, setSelectedEventDetail] = useState<EventoItem | null>(null);
  const [modalActiveTab, setModalActiveTab] = useState<"general" | "jugadores" | "minutos">("general");
  
  // Campos del formulario de edición en el modal
  const [editTipoCat, setEditTipoCat] = useState("entrenamiento");
  const [editCodigo, setEditCodigo] = useState("Co");
  const [editFecha, setEditFecha] = useState("2026-08-12");
  const [editHora, setEditHora] = useState("10:00");
  const [editDuracion, setEditDuracion] = useState(90);
  const [editLugar, setEditLugar] = useState("Pabellón Principal");
  const [editOrientacion, setEditOrientacion] = useState("");
  const [editCarga, setEditCarga] = useState("");
  const [editComentario, setEditComentario] = useState("");
  const [assignedPlayerIds, setAssignedPlayerIds] = useState<string[]>([]);

  // Pestaña 3: Minutos y Comentarios por deportista
  const [playerMinutesMap, setPlayerMinutesMap] = useState<Record<string, number>>({});
  const [playerCommentsMap, setPlayerCommentsMap] = useState<Record<string, string>>({});
  const [playerCommentTypesMap, setPlayerCommentTypesMap] = useState<Record<string, string>>({});
  const [playerTitularidadMap, setPlayerTitularidadMap] = useState<Record<string, "T" | "S">>({});

  // Form State para Nuevo Evento
  const [formTipoCat, setFormTipoCat] = useState("entrenamiento");
  const [formCodigo, setFormCodigo] = useState("Co");
  const [formFecha, setFormFecha] = useState("2026-08-12");
  const [formHora, setFormHora] = useState("10:00");
  const [formDuracion, setFormDuracion] = useState(90);
  const [formLugar, setFormLugar] = useState("Pabellón Principal");
  const [formOrientacion, setFormOrientacion] = useState("");
  const [formCarga, setFormCarga] = useState("");
  const [formComentario, setFormComentario] = useState("");

  // Estado para los minutos de BBDD (fuente de verdad)
  const [bbddMinutesMap, setBbddMinutesMap] = useState<Record<string, any>>({});

  // Cargar minutos de BBDD al inicio
  useEffect(() => {
    async function loadBbddMinutes() {
      try {
        const rows = await getMinutosJugadorEventoAll();
        const map: Record<string, any> = {};
        for (const row of rows) {
          if (!row.jugador_id || !row.fecha) continue;
          const dur = Number(row.minutos ?? row.duracion ?? 0);
          const key = `${row.jugador_id}_${row.fecha}_${row.evento_id}`;
          const keyShort = `${row.jugador_id}_${row.fecha}`;
          map[key] = { minutos: dur, duracion: dur, realiza: row.realiza !== undefined ? Boolean(row.realiza) : dur > 0 };
          map[keyShort] = { minutos: dur, duracion: dur, realiza: row.realiza !== undefined ? Boolean(row.realiza) : dur > 0 };
        }
        setBbddMinutesMap(map);
        
        // También sincronizar con localStorage para que el informe los tenga
        if (typeof window !== "undefined") {
          try {
            const existing = JSON.parse(localStorage.getItem("player_event_minutes_map_v1") || "{}");
            const merged = { ...existing, ...map };
            localStorage.setItem("player_event_minutes_map_v1", JSON.stringify(merged));
          } catch(e) {}
        }
      } catch (e) {
        console.warn("Error cargando minutos BBDD:", e);
      }
    }
    loadBbddMinutes();
  }, []);

  // Cargar Jugadores Reales del Equipo desde Supabase o localStorage
  useEffect(() => {
    async function loadRealTeamPlayers() {
      try {
        const realPlayers = await getActiveJugadores();
        if (realPlayers && realPlayers.length > 0) {
          setAllPlayersDB(realPlayers);
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem("jugadores_db_full_v1", JSON.stringify(realPlayers));
            } catch (e) {}
          }
          return;
        }
      } catch (err) {
        console.warn("No se pudieron cargar jugadores desde Supabase:", err);
      }

      if (typeof window !== "undefined") {
        try {
          const localJugadores = localStorage.getItem("jugadores_db_full_v1");
          if (localJugadores) {
            setAllPlayersDB(JSON.parse(localJugadores));
          }
        } catch (e) {}
      }
    }

    loadRealTeamPlayers();
  }, []);

  const loadDataFromStorage = useCallback(() => {
    if (typeof window !== "undefined") {
      pruneStaleFutureLocalStorage();
      try {
        const savedTipos = localStorage.getItem("tipos_evento_config_v1");
        if (savedTipos) {
          setTiposConfigList(JSON.parse(savedTipos));
        } else {
          setTiposConfigList(DEFAULT_TIPOS_EVENTO_CONFIG);
        }

        const savedPlayerEvents = localStorage.getItem("player_events_map_v1");
        if (savedPlayerEvents) {
          setPlayerEventsMap(JSON.parse(savedPlayerEvents));
        }

        // 1. Mapeo day_id -> fecha desde planificacion_days
        const savedDays = localStorage.getItem("planificacion_days_v5") || localStorage.getItem("planificacion_days_v1");
        if (savedDays) {
          try {
            const parsedDays = JSON.parse(savedDays);
            if (Array.isArray(parsedDays)) {
              const mapping: Record<string, string> = {};
              parsedDays.forEach((d: any) => {
                if (d?.id && d?.fecha) mapping[d.id] = d.fecha;
              });
              setDayIdToFecha(mapping);
            }
          } catch (e) {}
        }

        // 2. Cargar inmediatamente de localStorage para evitar parpadeos
        const localSavedBlocks = localStorage.getItem("eventos_bloques_map_v5") || localStorage.getItem("eventos_bloques_map_v1");
        if (localSavedBlocks) {
          try {
            const parsedBlocks = JSON.parse(localSavedBlocks);
            if (parsedBlocks && Object.keys(parsedBlocks).length > 0) {
              setEventosMap(parsedBlocks);
            }
          } catch (e) {}
        }
        
        // 3. Cargar datos autoritativos actualizados de la BBDD Supabase
        getEventosBloquesBBDD().then((dbData) => {
          if (dbData && Object.keys(dbData).length > 0) {
            setEventosMap(dbData);
            try {
              localStorage.setItem("eventos_bloques_map_v5", JSON.stringify(dbData));
              localStorage.setItem("eventos_bloques_map_v1", JSON.stringify(dbData));
            } catch (e) {}
          }
        }).catch((err) => {
          console.error("Error cargando eventos bloques BBDD:", err);
        });

        // 4. Cargar asignaciones autoritativas de jugadores desde la BBDD Supabase
        getPlayerEventsBBDD().then((dbPlayerEvents) => {
          if (dbPlayerEvents && Object.keys(dbPlayerEvents).length > 0) {
            setPlayerEventsMap((prev) => {
              const next = { ...prev, ...dbPlayerEvents };
              try {
                localStorage.setItem("player_events_map_v1", JSON.stringify(next));
              } catch (e) {}
              return next;
            });
          }
        }).catch((err) => {
          console.error("Error cargando playerEvents BBDD:", err);
        });

        // 5. Cargar comentarios autoritativos desde la BBDD Supabase y sincronizar con localStorage
        getPlayerCommentsBBDD().then((dbComments) => {
          if (dbComments && dbComments.length > 0) {
            try {
              const rawLocal = localStorage.getItem("comentarios_jugadores_v2");
              const localList: any[] = rawLocal ? JSON.parse(rawLocal) : [];
              const map = new Map<string, any>();
              localList.forEach((c) => map.set(c.id || `${c.jugador_id}_${c.fecha}_${c.tipo}_${c.texto}`, c));
              dbComments.forEach((c) => map.set(c.id || `${c.jugador_id}_${c.fecha}_${c.tipo}_${c.texto}`, c));
              const merged = Array.from(map.values());
              localStorage.setItem("comentarios_jugadores_v2", JSON.stringify(merged));
              localStorage.setItem("planificacion_comentarios_v1", JSON.stringify(merged));
              window.dispatchEvent(new Event("comentarios_updated"));
            } catch (e) {}
          }
        }).catch((err) => {
          console.error("Error cargando comentarios BBDD:", err);
        });

        // 6. Cargar sesiones autoritativas de BBDD para rivales y fechas
        getSesionesDiaRange().then((data) => {
          if (data && data.length > 0) {
            setDbDays(data);
            setDayIdToFecha((prev) => {
              const next = { ...prev };
              data.forEach((d: any) => {
                if (d?.id && d?.fecha) next[d.id] = d.fecha;
              });
              return next;
            });
          }
        }).catch((err) => {
          console.error("Error cargando sesiones_dia en eventos:", err);
        });

      } catch (e) {
        setTiposConfigList(DEFAULT_TIPOS_EVENTO_CONFIG);
      }
    }
  }, []);

  useEffect(() => {
    loadDataFromStorage();

    const handleStorageEvent = () => {
      loadDataFromStorage();
    };

    window.addEventListener("storage", handleStorageEvent);
    window.addEventListener("eventos_bloques_updated", handleStorageEvent);
    window.addEventListener("player_events_updated", handleStorageEvent);
    window.addEventListener("planificacion_updated", handleStorageEvent);
    return () => {
      window.removeEventListener("storage", handleStorageEvent);
      window.removeEventListener("eventos_bloques_updated", handleStorageEvent);
      window.removeEventListener("player_events_updated", handleStorageEvent);
      window.removeEventListener("planificacion_updated", handleStorageEvent);
    };
  }, [loadDataFromStorage]);

  // Clic fuera de los desplegables para cerrarlos
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterDropdownRef.current && !filterDropdownRef.current.contains(e.target as Node)) {
        setShowFilterDropdown(false);
      }
      if (playerDropdownRef.current && !playerDropdownRef.current.contains(e.target as Node)) {
        setShowPlayerDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getEventStyle = useCallback(
    (code: string, tipoCat: string) => {
      if (!code) return TIPOS_FALLBACK[tipoCat] || TIPOS_FALLBACK.otro;
      const cleanCode = code.trim().toLowerCase();

      const exact = tiposConfigList.find((t) => t.codigo.toLowerCase() === cleanCode);
      if (exact) {
        return {
          label: exact.nombre.replace(/\s*\([^)]*\)/g, "").trim(),
          bg: exact.bg,
          border: exact.border,
          color: exact.color,
          icon: getTipoIcon(cleanCode),
        };
      }

      const prefixMatch = tiposConfigList.find((t) => cleanCode.startsWith(t.codigo.toLowerCase()));
      if (prefixMatch) {
        return {
          label: prefixMatch.nombre.replace(/\s*\([^)]*\)/g, "").trim(),
          bg: prefixMatch.bg,
          border: prefixMatch.border,
          color: prefixMatch.color,
          icon: getTipoIcon(cleanCode),
        };
      }

      const fallback = TIPOS_FALLBACK[tipoCat] || TIPOS_FALLBACK.otro;
      return {
        ...fallback,
        label: getNombreCompletoEvento(code, tiposConfigList),
        icon: getTipoIcon(cleanCode),
      };
    },
    [tiposConfigList]
  );

  const saveMapToStorage = (newMap: Record<string, EventoBloque>) => {
    setEventosMap(newMap);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("eventos_bloques_map_v5", JSON.stringify(newMap));
        localStorage.setItem("eventos_bloques_map_v1", JSON.stringify(newMap));
        window.dispatchEvent(new Event("eventos_bloques_updated"));
        window.dispatchEvent(new Event("storage"));
      } catch (e) {
        console.error(e);
      }
    }
  };

  // Convertir el Mapa de Planificación en lista de eventos
  const eventosList = useMemo(() => {
    const list: EventoItem[] = [];
    const seenIds = new Set<string>();
    
    Object.entries(eventosMap).forEach(([key, ev]) => {
      if (!ev || !ev.tipo || !ev.tipo.trim()) return;

      const idToUse = ev.id || key;
      if (seenIds.has(idToUse)) return;
      seenIds.add(idToUse);

      let dateStr = "";
      if (ev.fecha && /^\d{4}-\d{2}-\d{2}$/.test(ev.fecha)) {
        dateStr = ev.fecha;
      } else if (ev.day_id && dayIdToFecha[ev.day_id]) {
        dateStr = dayIdToFecha[ev.day_id];
      } else {
        const parts = key.split("_slot_");
        if (parts[0] && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
          dateStr = parts[0];
        } else if (parts[0] && dayIdToFecha[parts[0]]) {
          dateStr = dayIdToFecha[parts[0]];
        }
      }
      if (!dateStr) return;
      if (dateStr < "2026-10-01") return; // nunca mostrar eventos anteriores al 01/10

      const tipoCat = getTipoCategoria(ev.tipo);
      const codigo = ev.tipo.trim();
      let nombreCompleto = getNombreCompletoEvento(codigo, tiposConfigList);
      if (/optimizador\s*opcional/i.test(nombreCompleto)) {
        nombreCompleto = nombreCompleto.replace(/optimizador\s*opcional/gi, "Campo Opcional");
      } else if (/optimizador/i.test(nombreCompleto)) {
        nombreCompleto = nombreCompleto.replace(/optimizador/gi, "Campo");
      }
      
      const titulo = ev.orientacion
        ? `${nombreCompleto} · ${ev.orientacion}`
        : ev.comentario
        ? `${nombreCompleto} · ${ev.comentario}`
        : nombreCompleto;

      list.push({
        id: idToUse,
        titulo,
        nombreCompleto,
        tipoCat,
        codigo,
        fecha: dateStr,
        horaInicio: ev.hora ? ev.hora.trim() : "",
        duracionMin: Number(ev.duracion) || 60,
        lugar: ev.lugar ? ev.lugar.trim() : "",
        orientacion: ev.orientacion ? ev.orientacion.trim() : "",
        carga: ev.carga ? ev.carga.trim() : "",
        comentario: ev.comentario ? ev.comentario.trim() : "",
        slotIdx: ev.slot !== undefined && ev.slot !== null ? Number(ev.slot) : 0,
        dayId: ev.day_id || dateStr,
      });
    });
    return list;
  }, [eventosMap, tiposConfigList, dayIdToFecha]);

  // Función ordenadora: prioriza horaInicio cronológica estricta por minutos; si no hay hora o es idéntica, ordena por slotIdx (#1, #2, #3...)
  const sortDayEvents = useCallback((a: EventoItem, b: EventoItem) => {
    const parseMins = (t?: string): number => {
      if (!t || !t.includes(":")) return 99999;
      const parts = t.trim().split(":");
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(h)) return 99999;
      return h * 60 + (isNaN(m) ? 0 : m);
    };
    const minA = parseMins(a.horaInicio);
    const minB = parseMins(b.horaInicio);
    if (minA !== minB) {
      return minA - minB;
    }
    return (a.slotIdx ?? 0) - (b.slotIdx ?? 0);
  }, []);

  const microcicloDays = useMemo(() => {
    const curr = new Date(selectedDateStr + "T12:00:00");
    const dayOfWeek = curr.getDay();
    const distanceToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

    const monday = new Date(curr);
    monday.setDate(curr.getDate() + distanceToMonday);

    const days = [];
    const dayNames = ["LUNES", "MARTES", "MIÉRCOLES", "JUEVES", "VIERNES", "SÁBADO", "DOMINGO"];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const isoStr = d.toISOString().split("T")[0];
      const dayNum = d.getDate();
      const monthShort = d.toLocaleString("es-ES", { month: "short" }).toUpperCase();

      const todayISO = new Date().toISOString().split("T")[0];
      days.push({
        dateStr: isoStr,
        dayName: dayNames[i],
        dayNum,
        monthShort,
        isToday: isoStr === todayISO,
        isSelected: isoStr === selectedDateStr,
      });
    }
    return days;
  }, [selectedDateStr]);

  const mesocicloWeeks = useMemo(() => {
    const mondayFirst = new Date(microcicloDays[0].dateStr + "T12:00:00");
    const weeks = [];
    const todayISO = new Date().toISOString().split("T")[0];

    for (let w = 0; w < 4; w++) {
      const weekDays = [];
      for (let d = 0; d < 7; d++) {
        const dateObj = new Date(mondayFirst);
        dateObj.setDate(mondayFirst.getDate() + w * 7 + d);
        const isoStr = dateObj.toISOString().split("T")[0];
        weekDays.push({
          dateStr: isoStr,
          dayNum: dateObj.getDate(),
          monthShort: dateObj.toLocaleString("es-ES", { month: "short" }),
          isToday: isoStr === todayISO,
        });
      }
      weeks.push({ weekNum: w + 1, days: weekDays });
    }
    return weeks;
  }, [microcicloDays]);

  const handlePrevPeriod = () => {
    const d = new Date(selectedDateStr + "T12:00:00");
    if (viewMode === "dia") d.setDate(d.getDate() - 1);
    else if (viewMode === "microciclo" || viewMode === "cronograma") d.setDate(d.getDate() - 7);
    else d.setDate(d.getDate() - 28);
    setSelectedDateStr(d.toISOString().split("T")[0]);
  };

  const handleNextPeriod = () => {
    const d = new Date(selectedDateStr + "T12:00:00");
    if (viewMode === "dia") d.setDate(d.getDate() + 1);
    else if (viewMode === "microciclo" || viewMode === "cronograma") d.setDate(d.getDate() + 7);
    else d.setDate(d.getDate() + 28);
    setSelectedDateStr(d.toISOString().split("T")[0]);
  };

  const handleGoToday = () => {
    setSelectedDateStr(new Date().toISOString().split("T")[0]);
  };

  // FILTRADO COMBINADO DE EVENTOS: POR TIPO DE EVENTO + POR CALENDARIO INDIVIDUAL DEL JUGADOR
  const filteredEventos = useMemo(() => {
    let list = eventosList;

    // 0. Ocultar readaptaciones si el switch está activado
    if (hideReadaptaciones) {
      list = list.filter((ev) => {
        const cat = (ev.tipoCat || "").toLowerCase();
        const code = (ev.codigo || "").toLowerCase();
        const nom = (ev.nombreCompleto || "").toLowerCase();
        const tit = (ev.titulo || "").toLowerCase();
        if (cat === "readaptacion") return false;
        if (code === "red" || code.startsWith("rea")) return false;
        if (nom.includes("readapt") || tit.includes("readapt")) return false;
        return true;
      });
    }

    // 1. Filtrado por tipo de evento (multiselección)
    if (selectedFilterTipos.length > 0 && selectedFilterTipos.length < FILTER_CATEGORIES.length) {
      list = list.filter((ev) => selectedFilterTipos.includes(ev.tipoCat.toLowerCase()));
    }

    // 2. Filtrado por Calendario Individual de Jugador (según player_events_map_v1 asignaciones)
    if (selectedJugadorId) {
      list = list.filter((ev) => {
        const keysToTry = [
          `${selectedJugadorId}_${ev.fecha}`,
          `${selectedJugadorId}_${ev.dayId}`,
        ];

        let assignedStr = "";
        for (const k of keysToTry) {
          if (playerEventsMap[k] !== undefined) {
            assignedStr = playerEventsMap[k];
            break;
          }
        }

        if (assignedStr !== undefined && assignedStr.trim() !== "") {
          const assignedCodes = assignedStr.split(",").map((c) => c.trim().toLowerCase());
          return assignedCodes.some((ac) => ev.codigo.toLowerCase().startsWith(ac) || ac.startsWith(ev.codigo.toLowerCase()));
        }

        const isPartido = ["pa", "pal", "pav", "pl", "pv"].includes(ev.codigo.toLowerCase());
        return isPartido || true;
      });
    }

    return list;
  }, [eventosList, selectedFilterTipos, selectedJugadorId, playerEventsMap, hideReadaptaciones]);

  const handleOpenCreateModal = (dateStr: string) => {
    setFormFecha(dateStr);
    setShowCreateModal(true);
  };

  const weekendMatch = useMemo(() => {
    return filteredEventos.find((ev) => {
      if (!microcicloDays.some((d) => d.dateStr === ev.fecha)) return false;
      const isSatOrSun = ev.fecha === microcicloDays[5]?.dateStr || ev.fecha === microcicloDays[6]?.dateStr;
      const isMatch = ev.tipoCat === "partido" || /PARTIT|PARTIDO|PAV|PAL|PL|PV/i.test(ev.codigo + ev.nombreCompleto);
      return isMatch || (isSatOrSun && /PARTIT|PARTIDO/i.test(ev.nombreCompleto + ev.titulo));
    });
  }, [filteredEventos, microcicloDays]);

  const handleQuickUpdateRivalForDate = (dateStr: string, currentName: string) => {
    const nuevoRival = window.prompt("Modificar nombre del rival:", currentName || "");
    if (nuevoRival === null) return;
    const cleanRival = nuevoRival.trim();
    if (!cleanRival) return;

    setCustomRivalByDate((prev) => ({ ...prev, [dateStr]: cleanRival }));

    if (typeof window !== "undefined") {
      try {
        const mapRaw = localStorage.getItem("rival_evento_map_v1");
        const map = mapRaw ? JSON.parse(mapRaw) : {};
        map[dateStr] = { ...(map[dateStr] || {}), rival: cleanRival };
        localStorage.setItem("rival_evento_map_v1", JSON.stringify(map));

        // Actualizar en planificacion_days_v5 si existe ese día
        const rawDays = localStorage.getItem("planificacion_days_v5") || localStorage.getItem("planificacion_days_v1");
        if (rawDays) {
          const arr = JSON.parse(rawDays);
          if (Array.isArray(arr)) {
            const updated = arr.map((d: any) => d.fecha === dateStr ? { ...d, rival: cleanRival } : d);
            localStorage.setItem("planificacion_days_v5", JSON.stringify(updated));
            localStorage.setItem("planificacion_days_v2", JSON.stringify(updated));
          }
        }
        window.dispatchEvent(new Event("eventos_bloques_updated"));
      } catch (e) {}
    }

    // Actualizar BBDD
    updateSesionDia(dateStr, { fecha: dateStr, rival: cleanRival }).catch(console.error);

    const matchedEscudo = findRivalEscudoUrl(cleanRival);
    upsertSingleRivalBBDD({
      nombre: cleanRival.toUpperCase(),
      escudo_url: matchedEscudo || "",
    }).catch(console.error);
  };

  const handleQuickUpdateRival = (newRival: string) => {
    const targetDate = microcicloDays[5]?.dateStr || microcicloDays[6]?.dateStr || microcicloDays[0]?.dateStr || "";
    if (targetDate) {
      handleQuickUpdateRivalForDate(targetDate, newRival);
    }
  };

  // RIVALES SEMANALES DINÁMICOS POR MICROCICLO (Soporta 1 o múltiples rivales por semana)
  const weekRivals = useMemo<Array<{ fecha: string; diaSemana: string; rival: string; escudoUrl: string; isHome: boolean; matchEvent?: EventoItem }>>(() => {
    if (!microcicloDays || microcicloDays.length === 0) return [];

    let rivalEventoMap: Record<string, any> = {};
    let planDaysMap: Record<string, any> = {};

    if (typeof window !== "undefined") {
      try {
        const rawMap = localStorage.getItem("rival_evento_map_v1");
        if (rawMap) rivalEventoMap = JSON.parse(rawMap);
      } catch (e) {}

      try {
        const rawDays = localStorage.getItem("planificacion_days_v5") || localStorage.getItem("planificacion_days_v1");
        if (rawDays) {
          const arr = JSON.parse(rawDays);
          if (Array.isArray(arr)) {
            arr.forEach((d: any) => {
              if (d?.fecha) planDaysMap[d.fecha] = d;
            });
          }
        }
      } catch (e) {}
    }

    const result: Array<{ fecha: string; diaSemana: string; rival: string; escudoUrl: string; isHome: boolean; matchEvent?: EventoItem }> = [];
    const seenFechas = new Set<string>();

    // Comprobar si hay partidos reales en la programación de la semana
    const hasMatchesInFiltered = filteredEventos.some((ev) => {
      if (!microcicloDays.some((d) => d.dateStr === ev.fecha)) return false;
      const code = (ev.codigo || "").toUpperCase();
      const name = (ev.nombreCompleto || "").toUpperCase();
      const isMatchCode = /^(?:PA|PAL|PAV|PL|PV|PAAM|PARTIDO|PARTIT)$/i.test(code);
      const isMatchName = /PARTIT|PARTIDO/i.test(code + " " + name) && !/PRE|POST|CAMPO|VIDEO|CHARLA|GYM/i.test(code + " " + name);
      return ev.tipoCat === "partido" || isMatchCode || isMatchName;
    });

    microcicloDays.forEach((day) => {
      const f = day.dateStr;
      const dayMatches = filteredEventos.filter((ev) => {
        if (ev.fecha !== f) return false;
        const code = (ev.codigo || "").toUpperCase();
        const name = (ev.nombreCompleto || "").toUpperCase();
        const isMatchCode = /^(?:PA|PAL|PAV|PL|PV|PAAM|PARTIDO|PARTIT)$/i.test(code);
        const isMatchName = /PARTIT|PARTIDO/i.test(code + " " + name) && !/PRE|POST|CAMPO|VIDEO|CHARLA|GYM/i.test(code + " " + name);
        return ev.tipoCat === "partido" || isMatchCode || isMatchName;
      });

      // Si la semana tiene partidos en la programación, SOLAMENTE los días con evento de partido tienen escudo
      if (hasMatchesInFiltered) {
        if (dayMatches.length === 0) {
          return; // No es día de partido -> no añadir escudo
        }
      } else {
        // Si aún no se han creado eventos en la semana, comprobar únicamente si sábado o domingo son partido
        const isWeekend = day.dateStr === microcicloDays[5]?.dateStr || day.dateStr === microcicloDays[6]?.dateStr;
        if (!isWeekend) {
          return;
        }
        const dbDay = dbDays.find((d: any) => d.fecha === f);
        const planDay = planDaysMap[f] || dbDay;
        const planCode = (planDay?.evento || planDay?.evento_am || dbDay?.evento || dbDay?.evento_am || "").toUpperCase();
        const isExplicit = /^(?:PA|PAL|PAV|PL|PV|PAAM|PARTIDO|PARTIT)$/i.test(planCode) || planDay?.md === "MD" || dbDay?.md === "MD";
        if (!isExplicit) {
          return;
        }
      }

      const dbDay = dbDays.find((d: any) => d.fecha === f);
      const planDay = planDaysMap[f] || dbDay;
      const rivalMapEntry = rivalEventoMap[f];

      let rivalName = "";
      if (customRivalByDate[f]) {
        rivalName = customRivalByDate[f];
      } else if (rivalMapEntry?.rival && rivalMapEntry.rival.trim()) {
        rivalName = rivalMapEntry.rival.trim();
      } else if (planDay?.rival && planDay.rival.trim()) {
        rivalName = planDay.rival.trim();
      } else if (dbDay?.rival && dbDay.rival.trim()) {
        rivalName = dbDay.rival.trim();
      } else if (dayMatches.length > 0) {
        const m = dayMatches[0];
        let cand = (m.comentario || m.orientacion || "").trim();
        if (cand && !/^JORNADA\s*\d+$/i.test(cand) && !/^2[ªa]\s*RONDA/i.test(cand)) {
          rivalName = cand;
        } else if (m.titulo) {
          const clean = m.titulo.replace(/PARTIDO|PARTIT|OFICIAL|JORNADA\s*\d+|2[ªa]\s*RONDA/gi, "").replace(/·|-|vs/gi, " ").trim();
          if (clean && !/^JORNADA\s*\d+$/i.test(clean) && !/^2[ªa]\s*RONDA/i.test(clean)) rivalName = clean;
        }
      }

      // Si todavía no se encuentra el rival por nombre específico, asociar rival por fecha o microciclo oficial
      if (!rivalName || rivalName.startsWith("RIVAL (")) {
        const mText = (dayMatches[0]?.comentario || dayMatches[0]?.orientacion || dayMatches[0]?.titulo || "").toUpperCase();
        if (mText.includes("2ª RONDA") || mText.includes("2A RONDA") || f === "2026-12-01") {
          rivalName = "RAYO VALLECANO";
        } else if (mText.includes("15") || f === "2026-12-06") {
          rivalName = "ANTEQUERA CF";
        } else if (mText.includes("14") || f === "2026-11-28") {
          rivalName = "VILLARREAL CF B";
        }
      }

      const diaAbrev = day.dayName.slice(0, 3).toUpperCase();
      if (!rivalName) {
        rivalName = "RIVAL";
      }

      const matchEv = dayMatches[0];
      const code = (matchEv?.codigo || planDay?.evento || planDay?.evento_am || rivalMapEntry?.evento || dbDay?.evento || dbDay?.evento_am || "").toUpperCase();
      const orient = (matchEv?.orientacion || planDay?.orientacion || dbDay?.orientacion || "").toUpperCase();
      const lugar = (matchEv?.lugar || planDay?.lugar || dbDay?.lugar || "").toUpperCase();

      const dayHasTravel = filteredEventos.some(
        (e) => e.fecha === f && (/VIAJE|AEROPUERTO|AEROPORT|DESPLAZAMIENTO/i.test(e.codigo + " " + e.nombreCompleto + " " + (e.lugar || "")) || e.tipoCat === "viaje")
      );

      let isHome = true;
      if (code === "PV" || code === "PAV" || orient.includes("VISITANTE") || orient.includes("FUERA") || lugar.includes("VISITANTE") || dayHasTravel || f === "2026-12-06") {
        isHome = false;
      } else if (code === "PL" || code === "PAL" || orient.includes("LOCAL") || orient.includes("CASA") || lugar.includes("SARDENYA")) {
        isHome = true;
      }

      const escudoUrl = findRivalEscudoUrl(rivalName);

      if (!seenFechas.has(f)) {
        seenFechas.add(f);
        result.push({
          fecha: f,
          diaSemana: diaAbrev,
          rival: rivalName,
          escudoUrl,
          isHome,
          matchEvent: matchEv,
        });
      }
    });

    return result;
  }, [microcicloDays, filteredEventos, customRivalByDate, dbDays]);

  const partitRivalText = useMemo(() => {
    if (weekRivals.length > 0) {
      return weekRivals.map((r) => r.rival).join(" / ");
    }
    if (!weekendMatch) return "";
    let text = weekendMatch.comentario || weekendMatch.orientacion || "";
    if (!text && weekendMatch.titulo) {
      const clean = weekendMatch.titulo.replace(/PARTIDO|PARTIT|OFICIAL|JORNADA\s*\d+/gi, "").replace(/·|-|vs/gi, " ").trim();
      if (clean) text = clean;
    }
    return text || weekendMatch.nombreCompleto || "";
  }, [weekRivals, weekendMatch]);

  const rivalEscudoUrl = useMemo(() => {
    if (weekRivals.length > 0) {
      return weekRivals[0].escudoUrl;
    }
    if (!partitRivalText) return "";
    return findRivalEscudoUrl(partitRivalText);
  }, [weekRivals, partitRivalText]);

  const semanaTexto = useMemo(() => {
    if (!microcicloDays || microcicloDays.length < 7) return "";
    const first = microcicloDays[0];
    const last = microcicloDays[6];

    const d1 = new Date(first.dateStr + "T12:00:00");
    const d2 = new Date(last.dateStr + "T12:00:00");

    const diaIni = d1.getDate();
    const diaFin = d2.getDate();

    const mesesEsp = [
      "enero", "febrero", "marzo", "abril", "mayo", "junio",
      "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
    ];

    const mesIni = mesesEsp[d1.getMonth()];
    const mesFin = mesesEsp[d2.getMonth()];

    if (d1.getMonth() === d2.getMonth()) {
      return `SEMANA DEL ${diaIni} AL ${diaFin} DE ${mesIni.toUpperCase()}`;
    }
    return `SEMANA DEL ${diaIni} DE ${mesIni.toUpperCase()} AL ${diaFin} DE ${mesFin.toUpperCase()}`;
  }, [microcicloDays]);

  const microcicloNum = useMemo(() => {
    const dFirst = new Date((microcicloDays[0]?.dateStr || selectedDateStr) + "T12:00:00");
    const seasonStart = new Date("2026-08-03T12:00:00");
    const diffTime = dFirst.getTime() - seasonStart.getTime();
    const diffWeeks = Math.floor(diffTime / (7 * 24 * 3600 * 1000)) + 1;
    return Math.max(1, diffWeeks);
  }, [microcicloDays, selectedDateStr]);

  const totalRows = useMemo(() => {
    let maxS = 4;
    microcicloDays.forEach((d) => {
      const evs = filteredEventos.filter((e) => e.fecha === d.dateStr);
      if (evs.length > maxS) maxS = evs.length;
      evs.forEach((e) => {
        if ((e.slotIdx ?? 0) >= maxS) maxS = (e.slotIdx ?? 0) + 1;
      });
    });
    return Math.max(4, maxS);
  }, [filteredEventos, microcicloDays]);

  // Coloca los eventos estrictamente ordenados cronológicamente por hora en las filas de la tabla
  const getDaySlots = useCallback((dayEvents: EventoItem[], numRows: number) => {
    const sorted = [...dayEvents].sort(sortDayEvents);
    const slots: (EventoItem | undefined)[] = new Array(numRows).fill(undefined);
    sorted.forEach((ev, idx) => {
      if (idx < numRows) {
        slots[idx] = ev;
      }
    });
    return slots;
  }, [sortDayEvents]);

  const getScheduleCellColor = useCallback((ev: EventoItem) => {
    const code = (ev.codigo || "").toUpperCase();
    const name = (ev.nombreCompleto || "").toUpperCase();
    const cat = (ev.tipoCat || "").toLowerCase();
    const orient = (ev.orientacion || "").toUpperCase();
    const com = (ev.comentario || "").toUpperCase();
    const lug = (ev.lugar || "").toUpperCase();
    const all = `${code} ${name} ${cat} ${orient} ${com} ${lug}`;

    // 1. Convocatoria Aeropuerto / Viaje (amarillo intenso)
    if (/AEROPORT|AEROPUERTO|VIAJE|DESPLAZAMIENTO/i.test(all) || cat === "viaje" || code === "VI") {
      return { bg: "#ffff00", text: "#000000", border: "#d4d400" };
    }
    // 2. Convocatoria estándar (azul grisáceo pastel)
    if (/CONVOCATORIA|CONV/i.test(code + " " + name)) {
      return { bg: "#d9e1f2", text: "#000000", border: "#b4c6e7" };
    }
    // 3. Video / Charla (rosa / coral pastel)
    if (cat === "charla" || /VIDEO|VÍDEO|CHARLA/i.test(code + " " + name) || code.startsWith("VD")) {
      return { bg: "#f8cecc", text: "#000000", border: "#e1a8a7" };
    }
    // 3b. Valoraciones (morado claro)
    if (/VALORACI/i.test(code + " " + name) || code === "VA" || code.startsWith("VA ")) {
      return { bg: "#e9d5ff", text: "#000000", border: "#c084fc" };
    }
    // 4. Gym / Coadyuvante / Fuerza (verde suave)
    if (cat === "gimnasio" || /GYM|GIMNASIO|FUERZA|COADYUVANTE/i.test(code + " " + name) || code === "GYM") {
      return { bg: "#9bc55b", text: "#000000", border: "#7ea647" };
    }
    // 5. Readaptación (lila pastel)
    if (cat === "readaptacion" || /READAPT|RED/i.test(code + " " + name)) {
      return { bg: "#e1d5e7", text: "#000000", border: "#c27ba0" };
    }

    // 6. CAMPO / Entrenamiento / Optimizador (todos con el mismo color naranja unificado #f4b183)
    // CRÍTICO: Debe evaluarse antes de Partido para que entrenamientos pre-partido o en MD-1 nunca se coloreen en azul
    const isCampo = (
      /CAMPO|ENTRENA|OPTIMIZADOR/i.test(code + " " + name) ||
      cat === "entrenamiento" ||
      ["E", "OP", "OOP", "CO", "CO1", "CO2", "CAMPO", "ENTRENA", "ENTRENAMIENTO", "TAC", "TACTICA", "REC", "RECUP"].includes(code) ||
      /CAMPO|ENTRENA|OPTIMIZADOR|TACTICA|TÁCTICA|RECUP/i.test(name) ||
      /CAMPO|ENTRENA|OPTIMIZADOR/i.test(all) ||
      (ev.nombreCompleto || "").toUpperCase().includes("CAMPO") ||
      (ev.codigo || "").toUpperCase() === "CAMPO"
    );
    if (isCampo) {
      return { bg: "#f4b183", text: "#000000", border: "#de9b6b" };
    }

    // 7. Partido Real (azul cielo / cyan)
    const isPartidoReal = !isCampo && (
      cat === "partido" ||
      ["PA", "PAL", "PAV", "PL", "PV", "PAAM", "PARTIDO", "PARTIT"].includes(code) ||
      (/PARTIT|PARTIDO/i.test(name) && !/PRE|POST/i.test(name))
    );
    if (isPartidoReal) {
      return { bg: "#5dade2", text: "#000000", border: "#3a8ec4" };
    }

    const styleConfig = getEventStyle(ev.codigo, ev.tipoCat);
    return { bg: styleConfig.bg || "#f1f5f9", text: "#000000", border: styleConfig.border || "#cbd5e1" };
  }, []);

  const renderCellContent = useCallback((ev: EventoItem) => {
    const code = (ev.codigo || "").toUpperCase();
    const name = (ev.nombreCompleto || "").toUpperCase();
    const orient = (ev.orientacion || "").trim();
    const com = (ev.comentario || "").trim();
    const lug = (ev.lugar || "").trim();

    let mainTitle = "";
    let subTitle = "";

    if (/convocatoria/i.test(name + " " + code)) {
      mainTitle = "CONVOCATORIA";
      if (/aeroport|aeropuerto|viaje/i.test(lug + " " + orient + " " + com)) {
        subTitle = lug || orient || com || "Aeroport del Prat";
      }
    } else if (/valoraci/i.test(name + " " + code) || code === "VA" || code.startsWith("VA ")) {
      mainTitle = "VALORACIONES";
      subTitle = com || orient || "";
    } else if (/video|vídeo|charla/i.test(name + " " + code) || code.startsWith("VD") || ev.tipoCat === "charla") {
      let extra = (orient || com).trim();
      if (!extra && /^(?:VD|VIDEO|VÍDEO)\s+(.+)$/i.test(code + " " + name)) {
        extra = (code + " " + name).match(/^(?:VD|VIDEO|VÍDEO)\s+(.+)$/i)?.[1] || "";
      }
      // Limpiar prefijos o repeticiones de la palabra VIDEO / VD
      while (/^(?:VD|VIDEO|VÍDEO)\b[\s:·-]*/i.test(extra)) {
        extra = extra.replace(/^(?:VD|VIDEO|VÍDEO)\b[\s:·-]*/i, "").trim();
      }
      if (/^(?:VD|VIDEO|VÍDEO)$/i.test(extra)) {
        extra = "";
      }

      // Si no tiene orientación manual, asignar según el orden de vídeos de la semana (1º ABP, 2º RIVAL, 3º PROPIO)
      if (!extra) {
        const weekDateStrs = new Set(microcicloDays.map((d) => d.dateStr));
        const allWeekVideos = filteredEventos
          .filter((e) => weekDateStrs.has(e.fecha) && (/video|vídeo|charla/i.test(e.codigo + " " + e.nombreCompleto) || e.codigo.startsWith("VD") || e.tipoCat === "charla"))
          .sort((a, b) => {
            if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
            return (a.horaInicio || "").localeCompare(b.horaInicio || "");
          });

        const videoIdx = allWeekVideos.findIndex((e) => e.id === ev.id || (e.fecha === ev.fecha && e.horaInicio === ev.horaInicio));
        if (videoIdx === 0) {
          extra = "ABP";
        } else if (videoIdx === 1) {
          extra = "RIVAL";
        } else {
          extra = "PROPIO";
        }
      }

      mainTitle = extra ? `VIDEO ${extra.toUpperCase()}` : "VIDEO";
    } else if (/gym|gimnasio|fuerza|coadyuvante/i.test(name + " " + code) || code === "GYM") {
      mainTitle = "GYM GRUPAL";
      if (lug) subTitle = lug.toUpperCase();
      else if (orient) subTitle = orient.toUpperCase();
    } else if (/partit|partido/i.test(name + " " + code) || /PAL|PAV|PL|PV|PAAM/.test(code) || ev.tipoCat === "partido") {
      // Buscar rival específico para este día y partido
      const rObj = weekRivals.find((r) => r.fecha === ev.fecha);
      const dbDay = dbDays.find((d: any) => d.fecha === ev.fecha);
      let rName = rObj?.rival || customRivalByDate[ev.fecha] || dbDay?.rival || "";
      if (!rName && typeof window !== "undefined") {
        try {
          const raw = localStorage.getItem("rival_evento_map_v1");
          if (raw) {
            const map = JSON.parse(raw);
            if (map[ev.fecha]?.rival) rName = map[ev.fecha].rival;
          }
        } catch (e) {}
      }
      if (!rName) {
        if (com && !/^JORNADA\s*\d+$/i.test(com.trim()) && !/^2[ªa]\s*RONDA/i.test(com.trim())) {
          rName = com.trim();
        } else if (orient && !/^JORNADA\s*\d+$/i.test(orient.trim()) && !/^2[ªa]\s*RONDA/i.test(orient.trim())) {
          rName = orient.trim();
        } else if (ev.titulo) {
          const clean = ev.titulo.replace(/PARTIDO|PARTIT|OFICIAL|JORNADA\s*\d+|2[ªa]\s*RONDA/gi, "").replace(/·|-|vs/gi, " ").trim();
          if (clean && !/^JORNADA\s*\d+$/i.test(clean) && !/^2[ªa]\s*RONDA/i.test(clean)) rName = clean;
        }
      }
      if (!rName && partitRivalText) {
        rName = partitRivalText;
      }

      // Si aún no hay nombre de rival, asociarlo por la fecha o ronda
      if (!rName || rName.startsWith("RIVAL (")) {
        const mText = (com + " " + orient + " " + (ev.titulo || "")).toUpperCase();
        if (mText.includes("2ª RONDA") || mText.includes("2A RONDA") || ev.fecha === "2026-12-01") {
          rName = "RAYO VALLECANO";
        } else if (mText.includes("15") || ev.fecha === "2026-12-06") {
          rName = "ANTEQUERA CF";
        } else if (mText.includes("14") || ev.fecha === "2026-11-28") {
          rName = "VILLARREAL CF B";
        }
      }

      let isHome = true;
      if (rObj !== undefined) {
        isHome = rObj.isHome;
      } else {
        const dayHasTravel = filteredEventos.some(
          (e) => e.fecha === ev.fecha && (/VIAJE|AEROPUERTO|AEROPORT|DESPLAZAMIENTO/i.test(e.codigo + " " + e.nombreCompleto + " " + (e.lugar || "")) || e.tipoCat === "viaje")
        );
        if (code === "PV" || code === "PAV" || orient.includes("VISITANTE") || orient.includes("FUERA") || lug.includes("VISITANTE") || dayHasTravel || ev.fecha === "2026-12-06") {
          isHome = false;
        } else if (code === "PL" || code === "PAL" || orient.includes("LOCAL") || orient.includes("CASA") || lug.includes("SARDENYA")) {
          isHome = true;
        }
      }

      const myClub = clubConfig?.nombreClub || activeTeam || "CE EUROPA";
      const localTeam = isHome ? myClub : (rName || "RIVAL");
      const visitanteTeam = isHome ? (rName || "RIVAL") : myClub;
      const teamsLine = `${localTeam.toUpperCase()} - ${visitanteTeam.toUpperCase()}`;

      let matchNote = "";
      if (/JORNADA\s*\d+/i.test(orient)) {
        matchNote = orient.trim();
      } else if (/JORNADA\s*\d+/i.test(com)) {
        matchNote = com.trim();
      } else if (orient && orient !== rName && !/LOCAL|VISITANTE/i.test(orient)) {
        matchNote = orient.trim();
      } else if (com && com !== rName && !/LOCAL|VISITANTE/i.test(com)) {
        matchNote = com.trim();
      }

      const time = ev.horaInicio ? ev.horaInicio : "";

      return (
        <div style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "3px 2px",
          lineHeight: 1.15,
        }}>
          <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.2px", color: "#000000" }}>
            PARTIDO
          </div>
          <div style={{ fontSize: "8.5px", fontWeight: 900, textTransform: "uppercase", color: "#000000", marginTop: "2px", lineHeight: 1.1 }}>
            {teamsLine}
          </div>
          {matchNote && (
            <div style={{ fontSize: "8.5px", fontWeight: 800, textTransform: "uppercase", color: "#1e293b", marginTop: "2px", opacity: 0.95 }}>
              {matchNote}
            </div>
          )}
          {time && (
            <div style={{ fontSize: "10px", fontWeight: 800, marginTop: "2px" }}>
              {time}
            </div>
          )}
        </div>
      );
    } else if (/entrena/i.test(name + " " + code)) {
      mainTitle = "ENTRENAMIENTO";
      if (lug) subTitle = lug.toUpperCase();
    } else {
      mainTitle = ev.nombreCompleto || ev.codigo;
      if (lug) subTitle = lug.toUpperCase();
      else if (orient) subTitle = orient.toUpperCase();
    }

    if (/optimizador\s*opcional/i.test(mainTitle)) {
      mainTitle = mainTitle.replace(/optimizador\s*opcional/gi, "CAMPO OPCIONAL");
    } else if (/optimizador/i.test(mainTitle)) {
      mainTitle = mainTitle.replace(/optimizador/gi, "CAMPO");
    }

    const time = ev.horaInicio ? ev.horaInicio : "";

    return (
      <div style={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "4px 2px",
        lineHeight: 1.25,
      }}>
        <div style={{ fontSize: mainTitle.length > 14 ? "9.5px" : "11px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.2px", lineHeight: 1.15 }}>
          {mainTitle}
        </div>
        {subTitle && (
          <div style={{ fontSize: "9px", fontWeight: 700, textTransform: "uppercase", marginTop: "2px", opacity: 0.95 }}>
            {subTitle}
          </div>
        )}
        {time && (
          <div style={{ fontSize: "10px", fontWeight: 800, marginTop: "2px" }}>
            {time}
          </div>
        )}
      </div>
    );
  }, [partitRivalText, weekRivals, customRivalByDate, clubConfig, activeTeam, microcicloDays, filteredEventos, dbDays]);

  const handleToggleFilterTipo = (catId: string) => {
    setSelectedFilterTipos((prev) => {
      if (prev.includes(catId)) {
        return prev.filter((id) => id !== catId);
      } else {
        return [...prev, catId];
      }
    });
  };

  const handleSelectAllFilters = () => {
    setSelectedFilterTipos(FILTER_CATEGORIES.map((c) => c.id));
  };

  const handleClearFilters = () => {
    setSelectedFilterTipos([]);
  };

  // ABRIR MODAL DE DETALLE, EDICIÓN, CONVOCATORIA Y MINUTO/OBSERVACIONES DE EVENTO
  const handleOpenEditModal = (ev: EventoItem) => {
    setSelectedEventDetail(ev);
    setModalActiveTab("general");

    setEditTipoCat(ev.tipoCat);
    setEditCodigo(ev.codigo);
    setEditFecha(ev.fecha);
    setEditHora(ev.horaInicio);
    setEditDuracion(ev.duracionMin);
    setEditLugar(ev.lugar);
    let initialOri = ev.orientacion || "";
    if (!initialOri && (/video|vídeo|charla/i.test(ev.codigo + " " + ev.nombreCompleto) || ev.codigo.startsWith("VD") || ev.tipoCat === "charla")) {
      const weekDateStrs = new Set(microcicloDays.map((d) => d.dateStr));
      const allWeekVideos = filteredEventos
        .filter((e) => weekDateStrs.has(e.fecha) && (/video|vídeo|charla/i.test(e.codigo + " " + e.nombreCompleto) || e.codigo.startsWith("VD") || e.tipoCat === "charla"))
        .sort((a, b) => {
          if (a.fecha !== b.fecha) return a.fecha.localeCompare(b.fecha);
          return (a.horaInicio || "").localeCompare(b.horaInicio || "");
        });
      const videoIdx = allWeekVideos.findIndex((e) => e.id === ev.id || (e.fecha === ev.fecha && e.horaInicio === ev.horaInicio));
      initialOri = videoIdx === 0 ? "ABP" : videoIdx === 1 ? "RIVAL" : "PROPIO";
    }
    setEditOrientacion(initialOri);
    setEditCarga(ev.carga || "");
    let teamCommTxt = ev.comentario || "";
    if (!teamCommTxt && typeof window !== "undefined") {
      try {
        const rawComms = localStorage.getItem("comentarios_jugadores_v2");
        if (rawComms) {
          const commList = JSON.parse(rawComms);
          const matchTeam = commList.find((c: any) => (c.jugador_id === "TEAM" || c.jugador_id === "team" || c.jugador_id === "EQUIPO") && (c.fecha === ev.fecha || c.day_id === ev.dayId || c.day_id === `d_${ev.fecha}`));
          if (matchTeam && matchTeam.texto) {
            teamCommTxt = matchTeam.texto;
          }
        }
      } catch (e) {}
    }
    setEditComentario(teamCommTxt);

    // Inicializar asignaciones de jugadores para este evento (vacío por defecto)
    const initialAssigned: string[] = [];
    const minutesObj: Record<string, number> = {};
    const commentsObj: Record<string, string> = {};
    const typesObj: Record<string, string> = {};
    const titularidadObj: Record<string, "T" | "S"> = {};

    let savedMinutesMap: Record<string, PlayerEventMinuteData> = {};
    if (typeof window !== "undefined") {
      try {
        const rawMinutes = localStorage.getItem("player_event_minutes_map_v1");
        if (rawMinutes) savedMinutesMap = JSON.parse(rawMinutes);
      } catch (e) {}
    }

    jugadoresList.forEach((j) => {
      const k1 = `${j.id}_${ev.fecha}`;
      const k2 = `${j.id}_${ev.dayId}`;
      const assignedStr = (playerEventsMap[k1] || playerEventsMap[k2] || "").trim();

      if (assignedStr) {
        const codes = assignedStr.split(",").map((c) => c.trim().toLowerCase());
        if (codes.some((c) => c === ev.codigo.toLowerCase() || ev.codigo.toLowerCase().startsWith(c) || c.startsWith(ev.codigo.toLowerCase()))) {
          initialAssigned.push(j.id);
        }
      }

      // Cargar minutaje guardado o valor por defecto
      const minuteKey = `${j.id}_${ev.fecha}_${ev.id}`;
      const minuteKeyShort = `${j.id}_${ev.fecha}_${ev.codigo}`;
      
      // Prioridad: 1) BBDD, 2) localStorage
      let savedData = bbddMinutesMap[minuteKey] || bbddMinutesMap[minuteKeyShort] || savedMinutesMap[minuteKey] || savedMinutesMap[minuteKeyShort];
      
      // Búsqueda agresiva (como el informe) para rescatar claves antiguas
      if (!savedData && savedMinutesMap && typeof savedMinutesMap === "object") {
        for (const [k, val] of Object.entries(savedMinutesMap)) {
          if (!val) continue;
          if (k.includes(ev.fecha)) {
             let prefix = k.split(ev.fecha)[0].replace(/_$/, "");
             if (prefix === j.id || (prefix.toLowerCase().includes(j.nombre.split(" ")[0].toLowerCase()))) {
                const isPaKey = k.endsWith("_Pa") || k.endsWith("_PaAm") || k.includes("_Pa_") || k.toLowerCase().includes("partido");
                if (isPaKey) {
                   savedData = val;
                   break;
                }
             }
          }
        }
      }

      // Buscar si hay comentario en comentarios_jugadores_v2 o planificacion_comentarios_v1
      let foundExternalComment = "";
      let foundExternalType = "OTR";
      if (typeof window !== "undefined") {
        try {
          const rawComms = localStorage.getItem("comentarios_jugadores_v2") || localStorage.getItem("planificacion_comentarios_v1");
          if (rawComms) {
            const commList = JSON.parse(rawComms);
            const matchComm = commList.find((c: any) => c.jugador_id === j.id && (c.fecha === ev.fecha || c.day_id === ev.dayId || c.day_id === `d_${ev.fecha}`));
            if (matchComm && matchComm.texto) {
              foundExternalComment = matchComm.texto;
              foundExternalType = matchComm.tipo || "OTR";
            }
          }
        } catch (e) {}
      }

      if (savedData !== undefined && savedData !== null) {
        const m = typeof savedData === "number" ? savedData : (savedData.minutos ?? savedData.duracion ?? ev.duracionMin);
        minutesObj[j.id] = m;
        commentsObj[j.id] = savedData.comentario || foundExternalComment || "";
        typesObj[j.id] = savedData.tipo || foundExternalType || "OTR";
        titularidadObj[j.id] = savedData.titularidad || (m > 45 ? "T" : "S");
      } else {
        const m = ev.duracionMin;
        minutesObj[j.id] = m;
        commentsObj[j.id] = foundExternalComment || "";
        typesObj[j.id] = foundExternalType || "OTR";
        titularidadObj[j.id] = m > 45 ? "T" : "S";
      }
    });

    setAssignedPlayerIds(initialAssigned);
    setPlayerMinutesMap(minutesObj);
    setPlayerCommentsMap(commentsObj);
    setPlayerCommentTypesMap(typesObj);
    setPlayerTitularidadMap(titularidadObj);
  };

  // GUARDAR EDICIÓN DE EVENTO, CONVOCATORIA, MINUTAJE Y COMENTARIOS
  const handleSaveEventEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEventDetail) return;

    // 1. Actualizar Bloque de Evento en `eventos_bloques_map_v1` y `v5`
    const newEventsMap = { ...eventosMap };
    
    let targetKey = "";
    Object.entries(newEventsMap).forEach(([k, v]) => {
      if (v.id === selectedEventDetail.id || k === `${selectedEventDetail.fecha}_slot_${selectedEventDetail.slotIdx}`) {
        targetKey = k;
      }
    });

    if (!targetKey) {
      targetKey = `${editFecha}_slot_${selectedEventDetail.slotIdx}`;
    }

    const updatedBlock: EventoBloque = {
      id: selectedEventDetail.id,
      day_id: editFecha,
      fecha: editFecha,
      slot: selectedEventDetail.slotIdx,
      tipo: editCodigo.trim() || "Co",
      hora: editHora,
      lugar: editLugar,
      duracion: String(editDuracion),
      orientacion: editOrientacion,
      carga: editCarga,
      comentario: editComentario,
    };

    newEventsMap[targetKey] = updatedBlock;
    saveMapToStorage(newEventsMap);

    // 2. Actualizar Asignaciones de Jugadores en `player_events_map_v1` (con fecha y con dayId)
    const newPlayerEventsMap = { ...playerEventsMap };

    jugadoresList.forEach((j) => {
      const keyFecha = `${j.id}_${editFecha}`;
      const keyId = selectedEventDetail.dayId ? `${j.id}_${selectedEventDetail.dayId}` : "";
      const existingStr = (newPlayerEventsMap[keyFecha] || (keyId ? newPlayerEventsMap[keyId] : "") || "").trim();
      let codesList = existingStr ? existingStr.split(",").map((c) => c.trim()).filter(Boolean) : [];

      const isAssigned = assignedPlayerIds.includes(j.id);

      if (isAssigned) {
        if (!codesList.some((c) => c.toLowerCase() === editCodigo.toLowerCase())) {
          codesList.push(editCodigo);
        }
      } else {
        codesList = codesList.filter((c) => c.toLowerCase() !== editCodigo.toLowerCase());
      }

      const assignedStr = codesList.join(", ");
      newPlayerEventsMap[keyFecha] = assignedStr;
      if (keyId) {
        newPlayerEventsMap[keyId] = assignedStr;
      }
    });

    setPlayerEventsMap(newPlayerEventsMap);

    // 3. Guardar Minutaje y Comentarios por Deportista en `player_event_minutes_map_v1`
    let savedMinutesMap: Record<string, PlayerEventMinuteData> = {};
    let rawSupabaseMinutesMap: Record<string, number> = {};
    let planifComentarios: any[] = [];

    if (typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("player_event_minutes_map_v1");
        if (raw) savedMinutesMap = JSON.parse(raw);
      } catch (e) {}

      jugadoresList.forEach((j) => {
        if (assignedPlayerIds.includes(j.id)) {
          const m = playerMinutesMap[j.id] ?? editDuracion;
          const tit = playerTitularidadMap[j.id] || (m > 45 ? "T" : "S");
          const minuteKey = `${j.id}_${editFecha}_${selectedEventDetail.id}`;
          const minuteKeyShort = `${j.id}_${editFecha}_${selectedEventDetail.codigo}`;
          
          const dataPayload = {
            minutos: m,
            comentario: playerCommentsMap[j.id] || "",
            tipo: playerCommentTypesMap[j.id] || "OTR",
            titularidad: tit,
          };
          
          savedMinutesMap[minuteKey] = dataPayload;
          savedMinutesMap[minuteKeyShort] = dataPayload;
          
          rawSupabaseMinutesMap[minuteKey] = m;
          rawSupabaseMinutesMap[minuteKeyShort] = m;
        }
      });

      // 4. Sincronizar Comentarios con `comentarios_jugadores_v2` y `planificacion_comentarios_v1` para Planificación
      try {
        const rawCom = localStorage.getItem("comentarios_jugadores_v2") || localStorage.getItem("planificacion_comentarios_v1");
        if (rawCom) planifComentarios = JSON.parse(rawCom);
      } catch (e) {}

      // Comentarios de jugadores
      jugadoresList.forEach((j) => {
        const userComment = playerCommentsMap[j.id]?.trim();
        const userType = playerCommentTypesMap[j.id] || "OTR";

        if (userComment && assignedPlayerIds.includes(j.id)) {
          const commentId = `com_${j.id}_${editFecha}_${userType}`;
          const existingIdx = planifComentarios.findIndex((c) => c.id === commentId || (c.jugador_id === j.id && c.fecha === editFecha && c.tipo === userType));

          const newCommentObj = {
            id: commentId,
            jugador_id: j.id,
            day_id: `d_${editFecha}`,
            fecha: editFecha,
            tipo: userType,
            texto: userComment,
          };

          if (existingIdx >= 0) {
            planifComentarios[existingIdx] = newCommentObj;
          } else {
            planifComentarios.push(newCommentObj);
          }
        }
      });

      // Comentario de TEAM / Sesión
      if (editComentario && editComentario.trim()) {
        const teamCommentId = `team_${editFecha}_com`;
        const existingTeamIdx = planifComentarios.findIndex((c) => c.id === teamCommentId || ((c.jugador_id === "TEAM" || c.jugador_id === "team") && c.fecha === editFecha));
        const newTeamObj = {
          id: teamCommentId,
          jugador_id: "TEAM",
          day_id: `d_${editFecha}`,
          fecha: editFecha,
          tipo: "TEC",
          texto: editComentario.trim(),
        };
        if (existingTeamIdx >= 0) {
          planifComentarios[existingTeamIdx] = newTeamObj;
        } else {
          planifComentarios.push(newTeamObj);
        }
      }

      try {
        localStorage.setItem("player_events_map_v1", JSON.stringify(newPlayerEventsMap));
        localStorage.setItem("player_event_minutes_map_v1", JSON.stringify(savedMinutesMap));
        localStorage.setItem("comentarios_jugadores_v2", JSON.stringify(planifComentarios));
        localStorage.setItem("planificacion_comentarios_v1", JSON.stringify(planifComentarios));
        
        window.dispatchEvent(new Event("player_events_updated"));
        window.dispatchEvent(new Event("eventos_bloques_updated"));
        window.dispatchEvent(new Event("comentarios_updated"));
        window.dispatchEvent(new Event("planificacion_updated"));
        window.dispatchEvent(new Event("storage"));
      } catch (err) {
        console.error("Error guardando datos localmente:", err);
      }
    }

    // 5. Guardar todo atómicamente en Supabase (sesiones_dia, sesiones_dia_bloques, estado_diario_jugador, minutos_jugador_evento)
    const assignmentRows = jugadoresList.map((j) => {
      const key = `${j.id}_${editFecha}`;
      const currentCodes = newPlayerEventsMap[key] || "";
      return {
        jugador_id: j.id,
        fecha: editFecha,
        evento_asignado: currentCodes || null,
      };
    });

    const minutoRows: Array<{ jugador_id: string; fecha: string; evento_id: string; duracion: number; titularidad?: string }> = [];
    jugadoresList.forEach((j) => {
      if (assignedPlayerIds.includes(j.id)) {
        const m = Number(playerMinutesMap[j.id] ?? editDuracion);
        const tit = playerTitularidadMap[j.id] || (m > 45 ? "T" : "S");
        const eventoId = selectedEventDetail!.codigo || editCodigo || "Pa";
        minutoRows.push({ jugador_id: j.id, fecha: editFecha, evento_id: eventoId, duracion: m, titularidad: tit });
      }
    });

    const commentsRows: Array<{ jugador_id: string; tipo: string; texto: string }> = [];
    jugadoresList.forEach((j) => {
      if (assignedPlayerIds.includes(j.id) && playerCommentsMap[j.id]?.trim()) {
        commentsRows.push({
          jugador_id: j.id,
          tipo: playerCommentTypesMap[j.id] || "OTR",
          texto: playerCommentsMap[j.id].trim(),
        });
      }
    });

    try {
      await saveEventDetailBBDD({
        fecha: editFecha,
        block: updatedBlock,
        assignments: assignmentRows,
        minutes: minutoRows,
        comments: commentsRows,
        teamComment: editComentario?.trim() || null,
      });

      setBbddMinutesMap((prev) => {
        const nextMap = { ...prev };
        minutoRows.forEach((r) => {
          const k1 = `${r.jugador_id}_${r.fecha}_${r.evento_id}`;
          const k2 = `${r.jugador_id}_${r.fecha}`;
          nextMap[k1] = { minutos: r.duracion, duracion: r.duracion, realiza: r.duracion > 0 };
          nextMap[k2] = { minutos: r.duracion, duracion: r.duracion, realiza: r.duracion > 0 };
        });
        return nextMap;
      });
    } catch (e) {
      console.error("Error guardando detalle del evento en BBDD:", e);
    }

    setSelectedEventDetail(null);
  };

  const handleTogglePlayerAssignment = (playerId: string) => {
    setAssignedPlayerIds((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      } else {
        return [...prev, playerId];
      }
    });
  };

  const handleSelectAllPlayers = () => {
    setAssignedPlayerIds(jugadoresList.map((j) => j.id));
  };

  const handleDeselectAllPlayers = () => {
    setAssignedPlayerIds([]);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    let targetSlot = 0;
    for (let s = 0; s < 6; s++) {
      const key = `${formFecha}_slot_${s}`;
      if (!eventosMap[key] || !eventosMap[key].tipo || !eventosMap[key].tipo.trim()) {
        targetSlot = s;
        break;
      }
    }

    const slotKey = `${formFecha}_slot_${targetSlot}`;
    const newBlock: EventoBloque = {
      id: `ev_${formFecha}_${targetSlot}`,
      day_id: formFecha,
      fecha: formFecha,
      slot: targetSlot,
      tipo: formCodigo.trim() || (formTipoCat === "gimnasio" ? "Gim" : formTipoCat === "partido" ? "Pa" : "Co"),
      hora: formHora,
      lugar: formLugar,
      duracion: String(formDuracion),
      orientacion: formOrientacion,
      carga: formCarga,
      comentario: formComentario,
    };

    const newMap = { ...eventosMap, [slotKey]: newBlock };
    saveMapToStorage(newMap);
    
    saveSingleBloqueBBDD({
      dayId: formFecha,
      fecha: formFecha,
      slot: targetSlot,
      block: newBlock,
    }).then(() => {
      window.dispatchEvent(new Event("eventos_bloques_updated"));
      window.dispatchEvent(new Event("planificacion_updated"));
    }).catch(e => {
      console.error("Failed to save to BBDD", e);
    });
    
    setShowCreateModal(false);
    setFormOrientacion("");
  };

  const handleDeleteEvent = (id: string, slotIdx: number, dateStr: string) => {
    if (confirm("¿Seguro que deseas eliminar este evento del calendario y de la planificación?")) {
      const newMap = { ...eventosMap };
      const slotKey = `${dateStr}_slot_${slotIdx}`;
      
      newMap[slotKey] = {
        id: id,
        day_id: dateStr,
        fecha: dateStr,
        slot: slotIdx,
        tipo: "",
        hora: "",
        lugar: "",
        duracion: "",
        orientacion: "",
        carga: "",
        comentario: "",
        num_jugadores: "",
        // competicion: "",
      };

      saveMapToStorage(newMap);
      
      saveSingleBloqueBBDD({
        dayId: dateStr,
        fecha: dateStr,
        slot: slotIdx,
        block: { tipo: "" },
      }).then(() => {
        window.dispatchEvent(new Event("eventos_bloques_updated"));
        window.dispatchEvent(new Event("planificacion_updated"));
      }).catch(e => {
        console.error("Failed to delete in BBDD", e);
      });
      
      setSelectedEventDetail(null);
    }
  };

  // Texto de etiqueta del filtro de tipos
  const filterButtonLabel = useMemo(() => {
    if (selectedFilterTipos.length === 0 || selectedFilterTipos.length === FILTER_CATEGORIES.length) {
      return "🏷️ Todos los eventos";
    }
    if (selectedFilterTipos.length === 1) {
      const found = FILTER_CATEGORIES.find((c) => c.id === selectedFilterTipos[0]);
      return found ? `${found.icon} ${found.label}` : "1 seleccionado";
    }
    return `🏷️ ${selectedFilterTipos.length} tipos seleccionados`;
  }, [selectedFilterTipos]);

  // Jugador seleccionado actualmente
  const selectedJugador = useMemo(() => {
    return jugadoresList.find((j) => j.id === selectedJugadorId);
  }, [jugadoresList, selectedJugadorId]);

  // Jugadores filtrados para el menú de selección individual
  const filteredJugadoresForSelect = useMemo(() => {
    if (!playerSearchQuery.trim()) return jugadoresList;
    const q = playerSearchQuery.trim().toLowerCase();
    return jugadoresList.filter(
      (j) =>
        j.nombre.toLowerCase().includes(q) ||
        (j.apodo && j.apodo.toLowerCase().includes(q)) ||
        (j.dorsal !== undefined && j.dorsal !== null && String(j.dorsal).includes(q))
    );
  }, [jugadoresList, playerSearchQuery]);

  return (
    <div style={{ background: "#f8fafc", minHeight: "100vh", padding: "16px", color: "#0f172a", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      {/* IMPRESIÓN IMPERATIVA DE ESTILOS CSS PARA EXPORTACIÓN PDF A4 LANDSCAPE */}
      <style jsx global>{`
        @page {
          size: 297mm 210mm;
          size: landscape;
          margin: 5mm 6mm 5mm 6mm;
        }
        @media print {
          html, body {
            width: 100% !important;
            height: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #0f172a !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            overflow: hidden !important;
          }
          .no-print {
            display: none !important;
          }
          .pdf-print-header {
            display: block !important;
            background: #ffffff !important;
            color: #0f172a !important;
            margin-top: 0 !important;
            margin-bottom: 6px !important;
            padding: 0 0 6px 0 !important;
            border: none !important;
            border-bottom: 2px solid #0284c7 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            page-break-inside: avoid !important;
            page-break-after: avoid !important;
            box-sizing: border-box !important;
            width: 100% !important;
          }
          .pdf-print-footer {
            display: none !important;
          }
          main {
            box-shadow: none !important;
            border: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            min-width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            background: transparent !important;
          }
          div, section, main, article {
            overflow: visible !important;
            max-width: 100% !important;
            box-sizing: border-box !important;
          }
          .programacio-wrapper {
            width: 100% !important;
            height: auto !important;
            max-height: 190mm !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            box-sizing: border-box !important;
          }
          .programacio-header {
            background: #b4c6e7 !important;
            border: 1px solid #7f99b8 !important;
            padding: 4px 10px !important;
            margin-bottom: 2px !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            page-break-inside: avoid !important;
            box-sizing: border-box !important;
          }
          .programacio-table {
            width: 100% !important;
            border-collapse: collapse !important;
            table-layout: fixed !important;
            border: 1px solid #7f99b8 !important;
            box-sizing: border-box !important;
          }
          .programacio-table th {
            border: 1px solid #7f99b8 !important;
            padding: 4px 2px !important;
            font-size: 10.5px !important;
            font-weight: 900 !important;
            color: #000000 !important;
            text-align: center !important;
            height: 8mm !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }
          .programacio-day-th {
            background: #8ea9db !important;
          }
          .programacio-table td {
            border: 1px solid #7f99b8 !important;
            padding: 2px 2px !important;
            height: 22mm !important;
            vertical-align: middle !important;
            text-align: center !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }
          .convocatoria-row th, .convocatoria-row td {
            background: #d9e1f2 !important;
            border: 1px solid #7f99b8 !important;
            padding: 2px 2px !important;
            height: 8mm !important;
            max-height: 8mm !important;
            text-align: center !important;
            vertical-align: middle !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }
          .programacio-obs {
            margin-top: 5px !important;
            padding: 2px !important;
            page-break-inside: avoid !important;
            box-sizing: border-box !important;
          }
          .programacio-obs {
            margin-top: 4px !important;
            padding: 4px 6px !important;
            min-height: 20mm !important;
            color: #000000 !important;
            page-break-inside: avoid !important;
            box-sizing: border-box !important;
          }
          .eventos-grid-week {
            display: grid !important;
            grid-template-columns: repeat(7, 1fr) !important;
            width: 100% !important;
            min-width: 100% !important;
            gap: 5px !important;
            height: 174mm !important;
            max-height: 174mm !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            box-sizing: border-box !important;
          }
          .eventos-day-col {
            height: 100% !important;
            min-height: 174mm !important;
            max-height: 174mm !important;
            width: 100% !important;
            border: 1.5px solid #cbd5e1 !important;
            border-radius: 6px !important;
            box-shadow: none !important;
            background: #f8fafc !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }
          .eventos-day-header {
            padding: 5px 4px !important;
            border-top-left-radius: 5px !important;
            border-top-right-radius: 5px !important;
            border-bottom: 1.5px solid #cbd5e1 !important;
            background: #f1f5f9 !important;
            text-align: center !important;
            box-sizing: border-box !important;
          }
          .eventos-day-header .day-name {
            font-size: 9.5px !important;
            font-weight: 800 !important;
            color: #475569 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.5px !important;
          }
          .eventos-day-header .day-num {
            font-size: 13px !important;
            font-weight: 900 !important;
            color: #0f172a !important;
            margin-top: 1px !important;
          }
          .eventos-card-list {
            padding: 5px !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 5px !important;
            flex: 1 !important;
            height: 100% !important;
            overflow: hidden !important;
            background: #ffffff !important;
            box-sizing: border-box !important;
          }
          .eventos-card-item {
            flex: 1 !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            padding: 6px 8px !important;
            border-width: 1.5px !important;
            border-radius: 5px !important;
            box-shadow: 0 1px 2px rgba(0,0,0,0.04) !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            margin-bottom: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box !important;
          }
          .eventos-card-item .ev-header {
            margin-bottom: 2px !important;
            font-size: 8.5px !important;
            font-weight: 900 !important;
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
          }
          .eventos-card-item .ev-body {
            display: flex !important;
            flex-direction: column !important;
            justify-content: center !important;
            flex: 1 !important;
            margin: 2px 0 !important;
          }
          .eventos-card-item .ev-title {
            font-size: 10px !important;
            font-weight: 900 !important;
            line-height: 1.25 !important;
            color: inherit !important;
          }
          .eventos-card-item .ev-sub {
            font-size: 8.5px !important;
            font-weight: 800 !important;
            line-height: 1.2 !important;
            margin-top: 2px !important;
            text-align: center !important;
            opacity: 0.95 !important;
          }
          .eventos-card-item .ev-footer {
            display: flex !important;
            justify-content: space-between !important;
            align-items: center !important;
            margin-top: auto !important;
          }
          .eventos-card-item .ev-loc {
            font-size: 8px !important;
            font-weight: 700 !important;
            opacity: 0.9 !important;
          }
          .eventos-card-item .ev-dur {
            font-size: 8px !important;
            font-weight: 700 !important;
            opacity: 0.85 !important;
          }
          .eventos-empty-day {
            flex: 1 !important;
            height: 100% !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            text-align: center !important;
            font-size: 10px !important;
            font-weight: 800 !important;
            color: #94a3b8 !important;
            background: #f8fafc !important;
            border: 1.5px dashed #cbd5e1 !important;
            border-radius: 5px !important;
            margin: 2px 0 !important;
            letter-spacing: 0.5px !important;
          }
          div[style*="minmax(140px"] {
            grid-template-columns: repeat(7, 1fr) !important;
            width: 100% !important;
          }
          div[style*="minmax(130px"] {
            grid-template-columns: 50px repeat(7, 1fr) !important;
            width: 100% !important;
          }
          div[style*="overflowX"], div[style*="overflow-x"] {
            overflow: visible !important;
            width: 100% !important;
          }
        }
      `}</style>

      {/* BARRA SUPERIOR DE ENCABEZADO Y ACCIONES */}
      <header
        className="no-print"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
          background: "#ffffff",
          padding: "12px 18px",
          borderRadius: "12px",
          border: "1px solid #cbd5e1",
          boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
          marginBottom: "16px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <Link
            href="/"
            style={{
              fontSize: "11px",
              fontWeight: 800,
              color: "#1e3a8a",
              background: "#e2e8f0",
              padding: "4px 10px",
              borderRadius: "6px",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            ← Menú
          </Link>
          <Link
            href="/calendario"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              fontSize: "11px",
              fontWeight: 800,
              color: "#0284c7",
              textDecoration: "none",
              background: "#e0f2fe",
              padding: "4px 10px",
              borderRadius: "6px",
            }}
          >
            Planificación
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <span style={{ fontSize: "22px" }}>🗓️</span>
            <div>
              <h1 style={{ fontSize: "16px", fontWeight: 900, color: "#0f172a", margin: 0, letterSpacing: "-0.02em" }}>
                CALENDARIO DE EQUIPO
              </h1>
            </div>
          </div>
        </div>

        {/* NAVEGACIÓN DE FECHAS */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <button
            type="button"
            onClick={handlePrevPeriod}
            style={{ border: "1px solid #cbd5e1", background: "#ffffff", borderRadius: "6px", padding: "4px 10px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}
          >
            ◀ Anterior
          </button>
          <button
            type="button"
            onClick={handleGoToday}
            style={{ border: "1px solid #0284c7", background: "#e0f2fe", color: "#0369a1", borderRadius: "6px", padding: "4px 12px", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={handleNextPeriod}
            style={{ border: "1px solid #cbd5e1", background: "#ffffff", borderRadius: "6px", padding: "4px 10px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}
          >
            Siguiente ▶
          </button>
          <span style={{ fontSize: "12px", fontWeight: 800, color: "#1e293b", paddingLeft: "6px" }}>
            {viewMode === "dia" && `Día ${selectedDateStr}`}
            {(viewMode === "microciclo" || viewMode === "cronograma") && `${microcicloDays[0].dayNum} ${microcicloDays[0].monthShort} - ${microcicloDays[6].dayNum} ${microcicloDays[6].monthShort} 2026`}
            {viewMode === "mesociclo" && `Mesociclo · Agosto/Septiembre`}
          </span>
        </div>

        {/* SELECTOR DE VISTAS (FILTRO TIPO + PASTILLAS + RELOJ + FILTRO JUGADOR AVATAR + NUEVO EVENTO + EXPORTAR PDF) */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {/* FILTRO MULTISELECCIÓN DE TIPOS DE EVENTOS */}
          <div ref={filterDropdownRef} style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowFilterDropdown((prev) => !prev)}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: selectedFilterTipos.length > 0 && selectedFilterTipos.length < FILTER_CATEGORIES.length ? "2px solid #0284c7" : "1px solid #cbd5e1",
                fontSize: "11px",
                fontWeight: 800,
                background: selectedFilterTipos.length > 0 && selectedFilterTipos.length < FILTER_CATEGORIES.length ? "#e0f2fe" : "#ffffff",
                color: selectedFilterTipos.length > 0 && selectedFilterTipos.length < FILTER_CATEGORIES.length ? "#0369a1" : "#0f172a",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.05)",
              }}
            >
              <span>{filterButtonLabel}</span>
              <span style={{ fontSize: "9px" }}>{showFilterDropdown ? "▲" : "▼"}</span>
            </button>

            {/* MENÚ DESPLEGABLE CON CHECKBOXES MULTISELECCIÓN */}
            {showFilterDropdown && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 4px)",
                  left: 0,
                  zIndex: 200,
                  background: "#ffffff",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)",
                  padding: "10px",
                  minWidth: "220px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: "6px" }}>
                  <span style={{ fontSize: "10px", fontWeight: 900, color: "#64748b", textTransform: "uppercase" }}>Filtrar Tipos</span>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button type="button" onClick={handleSelectAllFilters} style={{ background: "none", border: "none", fontSize: "10px", color: "#0284c7", fontWeight: 800, cursor: "pointer" }}>
                      Todos
                    </button>
                    <span style={{ color: "#cbd5e1", fontSize: "10px" }}>|</span>
                    <button type="button" onClick={handleClearFilters} style={{ background: "none", border: "none", fontSize: "10px", color: "#ef4444", fontWeight: 800, cursor: "pointer" }}>
                      Limpiar
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginTop: "2px" }}>
                  {FILTER_CATEGORIES.map((cat) => (
                    <label
                      key={cat.id}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "11px",
                        fontWeight: 800,
                        color: "#334155",
                        padding: "4px 6px",
                        borderRadius: "5px",
                        cursor: "pointer",
                        background: selectedFilterTipos.includes(cat.id) ? "#f0f9ff" : "transparent",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedFilterTipos.includes(cat.id)}
                        onChange={() => handleToggleFilterTipo(cat.id)}
                        style={{ cursor: "pointer" }}
                      />
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                    </label>
                  ))}
                </div>

                <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: "6px", display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={() => setShowFilterDropdown(false)}
                    style={{ background: "#0284c7", color: "#ffffff", border: "none", borderRadius: "5px", padding: "3px 10px", fontSize: "10.5px", fontWeight: 900, cursor: "pointer" }}
                  >
                    Listo
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* PASTILLAS PRINCIPALES DE VISTA */}
          <div style={{ display: "flex", background: "#f1f5f9", padding: "3px", borderRadius: "8px", border: "1px solid #cbd5e1" }}>
            <button
              type="button"
              onClick={() => setViewMode("dia")}
              style={{
                border: "none",
                background: viewMode === "dia" ? "#0284c7" : "transparent",
                color: viewMode === "dia" ? "#ffffff" : "#475569",
                borderRadius: "5px",
                padding: "4px 10px",
                fontSize: "11px",
                fontWeight: 900,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              Día
            </button>
            <button
              type="button"
              onClick={() => setViewMode("microciclo")}
              style={{
                border: "none",
                background: viewMode === "microciclo" ? "#0284c7" : "transparent",
                color: viewMode === "microciclo" ? "#ffffff" : "#475569",
                borderRadius: "5px",
                padding: "4px 10px",
                fontSize: "11px",
                fontWeight: 900,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              Microciclo
            </button>
            <button
              type="button"
              onClick={() => setViewMode("mesociclo")}
              style={{
                border: "none",
                background: viewMode === "mesociclo" ? "#0284c7" : "transparent",
                color: viewMode === "mesociclo" ? "#ffffff" : "#475569",
                borderRadius: "5px",
                padding: "4px 10px",
                fontSize: "11px",
                fontWeight: 900,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              Mesociclo
            </button>
          </div>

          {/* BOTÓN INDEPENDIENTE PEQUEÑO CON ICONO DE RELOJ */}
          <button
            type="button"
            title="Visión de Cronograma Horario Proporcional"
            onClick={() => setViewMode("cronograma")}
            style={{
              width: "32px",
              height: "32px",
              display: "grid",
              placeItems: "center",
              border: viewMode === "cronograma" ? "2px solid #7c3aed" : "1px solid #cbd5e1",
              background: viewMode === "cronograma" ? "#7c3aed" : "#ffffff",
              color: viewMode === "cronograma" ? "#ffffff" : "#475569",
              borderRadius: "8px",
              fontSize: "15px",
              cursor: "pointer",
              boxShadow: viewMode === "cronograma" ? "0 2px 8px rgba(124,58,237,0.3)" : "0 1px 3px rgba(0,0,0,0.06)",
              transition: "all 0.15s ease",
            }}
          >
            ⏱️
          </button>

          {/* BOTÓN FILTRO COMPACTO CON AVATAR Y FOTO DE DEPORTISTA */}
          <div ref={playerDropdownRef} style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setShowPlayerDropdown((prev) => !prev)}
              style={{
                height: "32px",
                padding: "0 10px",
                borderRadius: "8px",
                border: selectedJugadorId ? "2px solid #0284c7" : "1px solid #cbd5e1",
                background: selectedJugadorId ? "#e0f2fe" : "#ffffff",
                color: selectedJugadorId ? "#0369a1" : "#475569",
                fontSize: "11px",
                fontWeight: 900,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
              }}
            >
              {selectedJugador ? (
                selectedJugador.foto_url ? (
                  <img
                    src={selectedJugador.foto_url || undefined}
                    alt={(selectedJugador.apodo || selectedJugador.nombre || "").toUpperCase()}
                    style={{ width: "20px", height: "20px", borderRadius: "50%", objectFit: "cover", border: "1px solid #0284c7" }}
                  />
                ) : (
                  <div
                    style={{
                      width: "20px",
                      height: "20px",
                      borderRadius: "50%",
                      background: "#0284c7",
                      color: "#ffffff",
                      fontSize: "9px",
                      fontWeight: 900,
                      display: "grid",
                      placeItems: "center",
                      textTransform: "uppercase",
                    }}
                  >
                    {selectedJugador.nombre.substring(0, 2)}
                  </div>
                )
              ) : (
                <span style={{ fontSize: "14px" }}>👥</span>
              )}

              <span>{selectedJugador ? selectedJugador.nombre : "Todo el equipo"}</span>
              <span style={{ fontSize: "9px" }}>{showPlayerDropdown ? "▲" : "▼"}</span>
            </button>

            {/* MENÚ DESPLEGABLE DE SELECCIÓN DE JUGADOR DEPORTISTA CON FOTO DE AVATAR */}
            {showPlayerDropdown && (
              <div
                style={{
                  position: "absolute",
                  top: "calc(100% + 4px)",
                  right: 0,
                  zIndex: 200,
                  background: "#ffffff",
                  borderRadius: "10px",
                  border: "1px solid #cbd5e1",
                  boxShadow: "0 10px 25px -5px rgba(0,0,0,0.15)",
                  padding: "10px",
                  minWidth: "250px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: "2px" }}>
                  <span style={{ fontSize: "10px", fontWeight: 900, color: "#64748b", textTransform: "uppercase" }}>
                    Deportistas ({jugadoresList.length})
                  </span>
                </div>

                <input
                  type="text"
                  value={playerSearchQuery}
                  onChange={(e) => setPlayerSearchQuery(e.target.value)}
                  placeholder="🔍 Buscar por nombre o dorsal..."
                  style={{
                    padding: "5px 8px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    fontSize: "11px",
                    width: "100%",
                    outline: "none",
                  }}
                />

                <div style={{ maxHeight: "230px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "3px" }}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedJugadorId("");
                      setShowPlayerDropdown(false);
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      padding: "6px 8px",
                      borderRadius: "6px",
                      border: "none",
                      background: !selectedJugadorId ? "#e0f2fe" : "transparent",
                      color: !selectedJugadorId ? "#0369a1" : "#334155",
                      fontSize: "11px",
                      fontWeight: 800,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    <span style={{ fontSize: "14px" }}>👥</span>
                    <span>Todo el equipo (Vista General)</span>
                  </button>

                  {filteredJugadoresForSelect.map((j) => {
                    const isSelected = selectedJugadorId === j.id;
                    const posSimplificada = simplifyPosicion(j.posicion);

                    return (
                      <button
                        key={j.id}
                        type="button"
                        onClick={() => {
                          setSelectedJugadorId(j.id);
                          setShowPlayerDropdown(false);
                        }}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "6px 8px",
                          borderRadius: "6px",
                          border: "none",
                          background: isSelected ? "#0284c7" : "transparent",
                          color: isSelected ? "#ffffff" : "#334155",
                          fontSize: "11px",
                          fontWeight: 800,
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          {j.foto_url ? (
                            <img
                              src={j.foto_url || undefined}
                              alt={(j.apodo || j.nombre || "").toUpperCase()}
                              style={{ width: "22px", height: "22px", borderRadius: "50%", objectFit: "cover", border: isSelected ? "1px solid #ffffff" : "1px solid #cbd5e1" }}
                            />
                          ) : (
                            <div
                              style={{
                                width: "22px",
                                height: "22px",
                                borderRadius: "50%",
                                background: isSelected ? "#ffffff" : "#0284c7",
                                color: isSelected ? "#0284c7" : "#ffffff",
                                fontSize: "9px",
                                fontWeight: 900,
                                display: "grid",
                                placeItems: "center",
                                textTransform: "uppercase",
                              }}
                            >
                              {j.nombre.substring(0, 2)}
                            </div>
                          )}
                          <span>
                            {(j.apodo || j.nombre || "").toUpperCase()} {j.dorsal !== undefined && j.dorsal !== null && j.dorsal !== "" ? `(#${j.dorsal})` : ""}
                          </span>
                        </div>

                        {posSimplificada && (
                          <span style={{ fontSize: "9.5px", opacity: isSelected ? 0.9 : 0.7, fontWeight: 700, paddingLeft: "6px" }}>
                            {posSimplificada}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* BOTÓN OCULTAR / MOSTRAR READAPTACIONES */}
          <button
            type="button"
            className="no-print"
            onClick={handleToggleHideReadaptaciones}
            title={hideReadaptaciones ? "Clic para mostrar eventos de Readaptación" : "Clic para ocultar eventos de Readaptación"}
            style={{
              height: "32px",
              padding: "0 12px",
              borderRadius: "7px",
              border: hideReadaptaciones ? "1.5px solid #f59e0b" : "1px solid #cbd5e1",
              background: hideReadaptaciones ? "#fef3c7" : "#ffffff",
              color: hideReadaptaciones ? "#b45309" : "#334155",
              fontSize: "11px",
              fontWeight: 800,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
              transition: "all 0.15s ease",
            }}
          >
            <span>{hideReadaptaciones ? "👁️ Mostrar Readaptación" : "🙈 Ocultar Readaptación"}</span>
          </button>

          {/* BOTÓN TOGGLE FILA DE CONVOCATORIA CON SELECTOR DE MINUTOS DE ANTELACIÓN */}
          <div
            className="no-print"
            style={{
              display: "flex",
              alignItems: "center",
              height: "32px",
              borderRadius: "7px",
              border: showConvocatoriaRow ? "1.5px solid #0284c7" : "1px solid #cbd5e1",
              background: showConvocatoriaRow ? "#f0f9ff" : "#ffffff",
              boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
              overflow: "hidden",
            }}
          >
            <button
              type="button"
              onClick={handleToggleConvocatoriaRow}
              title={showConvocatoriaRow ? "Clic para ocultar fila de Convocatoria" : "Clic para activar fila de Convocatoria"}
              style={{
                border: "none",
                background: "transparent",
                color: showConvocatoriaRow ? "#0369a1" : "#475569",
                fontSize: "11px",
                fontWeight: 800,
                cursor: "pointer",
                padding: "0 9px",
                height: "100%",
                display: "flex",
                alignItems: "center",
                gap: "5px",
              }}
            >
              <span>{showConvocatoriaRow ? "🔔 Convocatoria" : "➕ Convocatoria"}</span>
            </button>

            {showConvocatoriaRow && (
              <div style={{ display: "flex", alignItems: "center", borderLeft: "1px solid #bae6fd", padding: "0 6px", height: "100%", background: "#e0f2fe" }}>
                <select
                  value={convocatoriaOffsetMins}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "custom") {
                      const promptVal = window.prompt("Minutos de antelación para la convocatoria antes del primer evento (ej. 15, 20, 25, 30, 45):", String(convocatoriaOffsetMins));
                      if (promptVal !== null) {
                        const num = parseInt(promptVal, 10);
                        if (!isNaN(num) && num >= 0) {
                          handleChangeConvocatoriaOffset(num);
                        }
                      }
                    } else {
                      handleChangeConvocatoriaOffset(Number(val));
                    }
                  }}
                  title="Cambiar minutos de antelación por defecto"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "#0369a1",
                    fontSize: "10.5px",
                    fontWeight: 900,
                    cursor: "pointer",
                    outline: "none",
                    padding: "2px 0",
                  }}
                >
                  <option value={15}>-15 min</option>
                  <option value={20}>-20 min</option>
                  <option value={30}>-30 min (defecto)</option>
                  <option value={45}>-45 min</option>
                  <option value={60}>-60 min (1h)</option>
                  {![15, 20, 30, 45, 60].includes(convocatoriaOffsetMins) && (
                    <option value={convocatoriaOffsetMins}>-{convocatoriaOffsetMins} min</option>
                  )}
                  <option value="custom">✏️ Otro...</option>
                </select>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setFormFecha(selectedDateStr);
              setShowCreateModal(true);
            }}
            style={{
              background: "#16a34a",
              color: "#ffffff",
              border: "none",
              borderRadius: "7px",
              padding: "5px 12px",
              fontSize: "11px",
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <span>+</span> Nuevo Evento
          </button>

          {/* BOTÓN EXPORTAR EN PDF (IMPRESIÓN HORIZONTAL DE 1 PÁGINA) */}
          <button
            type="button"
            className="no-print"
            onClick={() => setShowPdfModal(true)}
            style={{
              background: "#0284c7",
              color: "#ffffff",
              border: "none",
              borderRadius: "7px",
              padding: "5px 12px",
              fontSize: "11px",
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 1px 3px rgba(0,0,0,0.12)",
              display: "flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            <span>📄</span> Exportar PDF
          </button>
        </div>
      </header>

      {/* BANNER INFORMATIVO SI HAY UN CALENDARIO INDIVIDUALIZADO ACTIVO */}
      {selectedJugador && (
        <div
          className="no-print"
          style={{
            background: "#e0f2fe",
            border: "1.5px solid #0284c7",
            borderRadius: "10px",
            padding: "8px 14px",
            marginBottom: "14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            boxShadow: "0 2px 5px rgba(2,132,199,0.08)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "12px", fontWeight: 800, color: "#0369a1" }}>
            {selectedJugador.foto_url ? (
              <img
                src={selectedJugador.foto_url || undefined}
                alt={(selectedJugador.apodo || selectedJugador.nombre || "").toUpperCase()}
                style={{ width: "28px", height: "28px", borderRadius: "50%", objectFit: "cover", border: "1.5px solid #0284c7" }}
              />
            ) : (
              <div
                style={{
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  background: "#0284c7",
                  color: "#ffffff",
                  fontSize: "11px",
                  fontWeight: 900,
                  display: "grid",
                  placeItems: "center",
                  textTransform: "uppercase",
                }}
              >
                {selectedJugador.nombre.substring(0, 2)}
              </div>
            )}
            <div>
              <span>
                CALENDARIO INDIVIDUALIZADO: <strong>{(selectedJugador.apodo || selectedJugador.nombre || "").toUpperCase()}</strong> {selectedJugador.dorsal !== undefined && selectedJugador.dorsal !== null && selectedJugador.dorsal !== "" ? `(#${selectedJugador.dorsal})` : ""} {selectedJugador.posicion ? `· ${simplifyPosicion(selectedJugador.posicion)}` : ""}
              </span>
              <span style={{ fontSize: "10.5px", fontWeight: 700, display: "block", color: "#0284c7" }}>
                Filtrado de eventos personalizado según la asignación individual realizada en Planificación
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedJugadorId("")}
            style={{
              background: "#ffffff",
              border: "1px solid #0284c7",
              color: "#0369a1",
              borderRadius: "6px",
              padding: "4px 12px",
              fontSize: "11px",
              fontWeight: 900,
              cursor: "pointer",
            }}
          >
            ✕ Ver Todo el Equipo
          </button>
        </div>
      )}

      {/* CABECERA EXCLUSIVA PARA LA EXPORTACIÓN EN PDF (IMPRESIÓN LANDSCAPE) */}
      {viewMode !== "microciclo" && (
        <div
          className="pdf-print-header"
          style={{
            display: "none",
            width: "100%",
            marginBottom: "6px",
            background: "#ffffff",
            borderBottom: "2px solid #0284c7",
            paddingBottom: "6px",
            color: "#0f172a",
            boxSizing: "border-box",
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: "12px", width: "100%" }}>
            {/* LADO IZQUIERDO: ESCUDO + DATOS DEL CLUB */}
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <img
                src={clubConfig?.escudoUrl || "/ce-europa.png"}
                alt={clubConfig?.nombreClub || "Club"}
                style={{
                  height: "44px",
                  width: "44px",
                  objectFit: "contain",
                }}
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "/ce-europa.png";
                }}
              />
              <div style={{ display: "flex", flexDirection: "column" }}>
                <div style={{ fontSize: "14px", fontWeight: 900, color: "#0f172a", textTransform: "uppercase", letterSpacing: "0.5px", lineHeight: 1.2 }}>
                  {clubConfig?.nombreClub || activeTeam || "CE EUROPA"}
                </div>
                <div style={{ fontSize: "10px", fontWeight: 700, color: "#0284c7", marginTop: "1px", lineHeight: 1.2 }}>
                  {clubConfig?.categoria || "1er Equipo"} · Área de Rendimiento
                </div>
                <div style={{ fontSize: "8.5px", fontWeight: 600, color: "#64748b" }}>
                  Temporada {clubConfig?.temporadaActiva || "2026/27"}
                </div>
              </div>
            </div>

            {/* CENTRO: TÍTULO DESTACADO Y RANGO DE FECHAS */}
            <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <div style={{
                fontSize: "15px",
                fontWeight: 900,
                textTransform: "uppercase",
                letterSpacing: "1px",
                color: "#0f172a",
                lineHeight: 1.2,
              }}>
                CALENDARIO DE EQUIPO
              </div>
              <div style={{
                fontSize: "11px",
                fontWeight: 800,
                color: "#0369a1",
                background: "#f0f9ff",
                border: "1px solid #bae6fd",
                padding: "2px 12px",
                borderRadius: "12px",
                marginTop: "3px",
                display: "inline-block",
              }}>
                {viewMode === "dia" && `Agenda Diaria · ${selectedDateStr}`}
                {viewMode === "cronograma" && (
                  `Microciclo · ${microcicloDays[0]?.dayNum} ${microcicloDays[0]?.monthShort} — ${microcicloDays[6]?.dayNum} ${microcicloDays[6]?.monthShort} 2026`
                )}
                {viewMode === "mesociclo" && `Planificación Mesociclo`}
              </div>
              {selectedJugador && (
                <div style={{ fontSize: "9px", fontWeight: 700, color: "#64748b", marginTop: "2px" }}>
                  Ficha Individual: {(selectedJugador.apodo || selectedJugador.nombre || "").toUpperCase()}
                </div>
              )}
            </div>

            {/* LADO DERECHO: METADATA OFICIAL */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "center" }}>
              <div style={{ fontSize: "11px", fontWeight: 900, letterSpacing: "0.6px", color: "#0284c7", textTransform: "uppercase" }}>
                TOP PLAY TRAINING
              </div>
              <div style={{ fontSize: "9.5px", fontWeight: 700, color: "#64748b", marginTop: "1px" }}>
                Planificación Semanal
              </div>
              <div style={{ fontSize: "8.5px", color: "#94a3b8", fontWeight: 600, marginTop: "1px" }}>
                Emitido: {new Date().toLocaleDateString("es-ES")}
              </div>
            </div>
          </div>

          {/* COMENTARIOS LIMPIOS SI SE ESCRIBIERON EN EL MODAL DE PDF */}
          {pdfComment.trim() !== "" && (
            <div
              style={{
                marginTop: "6px",
                padding: "4px 8px",
                background: "#f8fafc",
                borderLeft: "3px solid #0284c7",
                borderRadius: "3px",
                fontSize: "9.5px",
                lineHeight: "1.3",
                color: "#334155",
                fontWeight: 600,
                whiteSpace: "pre-wrap",
              }}
            >
              {pdfComment}
            </div>
          )}
        </div>
      )}

      {/* CONTENIDO PRINCIPAL SEGÚN VISTA SELECCIONADA */}
      <main style={{ background: "#ffffff", borderRadius: "12px", border: "1px solid #cbd5e1", boxShadow: "0 4px 12px rgba(0,0,0,0.03)", padding: "16px" }}>
        {/* ========================================================================= */}
        {/* VISTA 1: VISTA DE DÍA (DAY VIEW)                                          */}
        {/* ========================================================================= */}
        {viewMode === "dia" && (
          <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: "16px" }}>
            {/* PANEL LATERAL DE INFORMACIÓN DEL DÍA */}
            <div style={{ background: "#f8fafc", borderRadius: "8px", padding: "14px", border: "1px solid #e2e8f0" }}>
              <div style={{ borderBottom: "1px solid #cbd5e1", paddingBottom: "8px", marginBottom: "12px" }}>
                <span style={{ fontSize: "10px", fontWeight: 900, color: "#0284c7", textTransform: "uppercase" }}>Agenda Diaria</span>
                <h2 style={{ fontSize: "18px", fontWeight: 900, margin: "2px 0 0 0" }}>{selectedDateStr}</h2>
              </div>

              {showConvocatoriaRow && (() => {
                const todayEvents = filteredEventos
                  .filter((e) => e.fecha === selectedDateStr)
                  .sort(sortDayEvents);
                const convInfo = resolveConvocatoriaForDate(selectedDateStr, todayEvents);
                return (
                  <div
                    onClick={() => openConvocatoriaModal(selectedDateStr, selectedDateStr, todayEvents)}
                    style={{
                      marginBottom: "12px",
                      padding: "8px 10px",
                      borderRadius: "7px",
                      background: "#d9e1f2",
                      border: "1px solid #7f99b8",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                    title="Clic para editar la hora de convocatoria de este día"
                  >
                    <div>
                      <div style={{ fontSize: "9.5px", fontWeight: 900, color: "#1e3a8a", textTransform: "uppercase" }}>
                        🔔 Convocatoria {convInfo.isCustom && !convInfo.isHidden ? "· Fija" : ""}
                      </div>
                      <div style={{ fontSize: "13px", fontWeight: 900, color: "#0f172a" }}>
                        {convInfo.displayTime || "Sin asignar"}
                      </div>
                    </div>
                    <span className="no-print" style={{ fontSize: "11px", fontWeight: 800, color: "#1e3a8a" }}>
                      ✏️
                    </span>
                  </div>
                );
              })()}

              <div style={{ marginBottom: "16px" }}>
                <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#64748b", textTransform: "uppercase" }}>
                  Eventos del día ({filteredEventos.filter((e) => e.fecha === selectedDateStr).length})
                </span>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", marginTop: "6px" }}>
                  {filteredEventos
                    .filter((e) => e.fecha === selectedDateStr)
                    .map((ev) => {
                      const styleConfig = getEventStyle(ev.codigo, ev.tipoCat);
                      return (
                        <div
                          key={ev.id}
                          onClick={() => handleOpenEditModal(ev)}
                          style={{
                            padding: "6px 8px",
                            borderRadius: "6px",
                            border: `1.5px solid ${styleConfig.border}`,
                            background: styleConfig.bg,
                            color: styleConfig.color,
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: "11px", fontWeight: 900 }}>{styleConfig.icon} {ev.titulo}</div>
                          <div style={{ fontSize: "10px", fontWeight: 700, opacity: 0.9 }}>⏰ {ev.horaInicio} ({ev.duracionMin} min) · 📍 {ev.lugar}</div>
                        </div>
                      );
                    })}
                  {filteredEventos.filter((e) => e.fecha === selectedDateStr).length === 0 && (
                    <div style={{ fontSize: "11px", color: "#94a3b8", fontStyle: "italic", textAlign: "center", padding: "12px" }}>
                      Sin eventos programados para este día
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* CRONOGRAMA HORARIO DEL DÍA (08:00 A 21:00) */}
            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
              {HOUR_SLOTS.map((hora) => {
                const eventsAtHour = filteredEventos.filter(
                  (e) => e.fecha === selectedDateStr && e.horaInicio.startsWith(hora.split(":")[0])
                );

                return (
                  <div
                    key={hora}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "60px 1fr",
                      alignItems: "center",
                      minHeight: "44px",
                      borderBottom: "1px solid #f1f5f9",
                    }}
                  >
                    <span style={{ fontSize: "11px", fontWeight: 800, color: "#64748b" }}>{hora}</span>
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", padding: "4px 0" }}>
                      {eventsAtHour.map((ev) => {
                        const styleConfig = getEventStyle(ev.codigo, ev.tipoCat);
                        return (
                          <div
                            key={ev.id}
                            onClick={() => handleOpenEditModal(ev)}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              padding: "6px 12px",
                              borderRadius: "6px",
                              border: `1.5px solid ${styleConfig.border}`,
                              background: styleConfig.bg,
                              color: styleConfig.color,
                              fontWeight: 800,
                              fontSize: "11px",
                              cursor: "pointer",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                            }}
                          >
                            <span>{styleConfig.icon}</span>
                            <span>{ev.titulo}</span>
                            <span style={{ fontSize: "9.5px", background: "rgba(255,255,255,0.7)", padding: "1px 4px", borderRadius: "3px" }}>
                              {ev.lugar}
                            </span>
                            {ev.carga && <span style={{ fontSize: "9.5px", fontWeight: 900 }}>⚡ {ev.carga}</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VISTA 2: VISTA DE MICROCICLO - PROGRAMACIÓ SETMANAL (FORMATO OFICIAL)     */}
        {/* ========================================================================= */}
        {viewMode === "microciclo" && (
          <div className="programacio-wrapper" style={{ width: "100%", overflowX: "auto" }}>
            {/* CABECERA OFICIAL TIPO EXCEL (PROGRAMACIÓ SETMANAL) */}
            {/* CABECERA OFICIAL TIPO EXCEL (PROGRAMACIÓN SEMANAL) */}
            <div
              className="programacio-header"
              style={{
                background: "#b4c6e7",
                border: "1px solid #7f99b8",
                padding: "6px 12px",
                marginBottom: "3px",
                display: "grid",
                gridTemplateColumns: "150px 1fr 150px",
                alignItems: "center",
                boxSizing: "border-box",
              }}
            >
              {/* LADO IZQUIERDO: ESCUDO ARRIBA + NOMBRE CLUB Y EQUIPO DEBAJO */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center" }}>
                <img
                  src={clubConfig?.escudoUrl || "/ce-europa.png"}
                  alt={clubConfig?.nombreClub || "Club"}
                  style={{ height: "36px", width: "36px", objectFit: "contain" }}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = "/ce-europa.png";
                  }}
                />
                <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", color: "#000000", marginTop: "2px", lineHeight: 1.1 }}>
                  {clubConfig?.nombreClub || activeTeam || "CE EUROPA"}
                </div>
                <div style={{ fontSize: "9px", fontWeight: 700, color: "#1e293b", textTransform: "uppercase", marginTop: "1px", lineHeight: 1.1 }}>
                  {clubConfig?.categoria || "1er Equipo"}
                </div>
              </div>

              {/* CENTRO: PROGRAMACIÓN SEMANAL + SEMANA DEL X AL Y DE MES */}
              <div style={{ textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <div style={{ fontSize: "16px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.5px", color: "#000000", lineHeight: 1.15 }}>
                  PROGRAMACIÓN SEMANAL
                </div>
                <div style={{ fontSize: "12px", fontWeight: 800, textTransform: "uppercase", color: "#000000", marginTop: "3px", lineHeight: 1.15 }}>
                  {semanaTexto}
                </div>
              </div>

              {/* LADO DERECHO: TEMPORADA ARRIBA + EL/LOS RIVALES Y SUS ESCUDOS A LA DERECHA DEL TODO */}
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", justifyContent: "center", textAlign: "center", justifySelf: "end", minWidth: "130px" }}>
                <div style={{ fontSize: "9.5px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.5px", color: "#475569", marginBottom: "3px", alignSelf: "flex-end" }}>
                  TEMPORADA {clubConfig?.temporadaActiva || "2026-27"}
                </div>
                {weekRivals.length > 0 ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "16px" }}>
                    {weekRivals.map((item, rIdx) => (
                      <div
                        key={rIdx}
                        style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
                        onClick={() => handleQuickUpdateRivalForDate(item.fecha, item.rival)}
                        title={`Clic para modificar rival (${item.diaSemana})`}
                      >
                        {item.escudoUrl ? (
                          <img
                            src={item.escudoUrl}
                            alt={item.rival}
                            style={{ height: "36px", width: "36px", objectFit: "contain" }}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                          />
                        ) : (
                          <div style={{ height: "34px", width: "34px", borderRadius: "50%", background: "#e2e8f0", display: "grid", placeItems: "center", fontSize: "16px" }}>
                            🛡️
                          </div>
                        )}
                        <div style={{ fontSize: "10.5px", fontWeight: 900, textTransform: "uppercase", color: "#000000", marginTop: "2px", lineHeight: 1.1, textAlign: "center" }}>
                          {item.rival.replace(/\s*\([A-ZÁÉÍÓÚa-záéíóú0-9\s-]+\)\s*$/gi, "").trim()}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
                    onClick={() => {
                      const defDate = microcicloDays[5]?.dateStr || microcicloDays[6]?.dateStr || microcicloDays[0]?.dateStr || "";
                      const nuevoRival = window.prompt("Añadir nombre del rival de la semana:");
                      if (nuevoRival && nuevoRival.trim() && defDate) {
                        handleQuickUpdateRivalForDate(defDate, nuevoRival.trim());
                      }
                    }}
                    title="Clic para añadir rival a la semana"
                  >
                    <div style={{ height: "34px", width: "34px", borderRadius: "50%", background: "#e2e8f0", display: "grid", placeItems: "center", fontSize: "16px" }}>
                      🛡️
                    </div>
                    <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", color: "#000000", marginTop: "2px", lineHeight: 1.1 }}>
                      AÑADIR RIVAL
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* TABLA MATRIZ 7 COLUMNAS x 4+ FILAS DE SLOTS */}
            <table
              className="programacio-table"
              style={{
                width: "100%",
                borderCollapse: "collapse",
                tableLayout: "fixed",
                border: "1px solid #7f99b8",
                background: "#ffffff",
                boxSizing: "border-box",
              }}
            >
              <thead>
                <tr>
                  {microcicloDays.map((day, idx) => {
                    const diaMes = `${String(day.dayNum).padStart(2, "0")}/${day.dateStr.split("-")[1]}`;
                    return (
                      <th
                        key={idx}
                        className="programacio-day-th"
                        style={{
                          background: "#8ea9db",
                          border: "1px solid #7f99b8",
                          padding: "5px 2px",
                          color: "#000000",
                          textAlign: "center",
                          width: "14.285%",
                          boxSizing: "border-box",
                        }}
                      >
                        <div style={{ fontSize: "11px", fontWeight: 900, textTransform: "uppercase", lineHeight: 1.15 }}>
                          {day.dayName}
                        </div>
                        <div style={{ fontSize: "9.5px", fontWeight: 700, color: "#1e293b", marginTop: "2px", lineHeight: 1.1 }}>
                          {diaMes}
                        </div>
                      </th>
                    );
                  })}
                </tr>

                {/* FILA DE CONVOCATORIA (ENTRE EL DÍA Y EL PRIMER EVENTO, ALTURA DEL DÍA, CELDA EN GRIS, 30 MIN ANTES O HORA FIJADA) */}
                {showConvocatoriaRow && (
                  <tr className="convocatoria-row">
                    {microcicloDays.map((day, idx) => {
                      const dayEvents = filteredEventos
                        .filter((e) => e.fecha === day.dateStr)
                        .sort(sortDayEvents);

                      const convInfo = resolveConvocatoriaForDate(day.dateStr, dayEvents);
                      const { displayTime, isCustom, isHidden } = convInfo;

                      return (
                        <th
                          key={`conv-${idx}`}
                          onClick={() => openConvocatoriaModal(day.dateStr, day.dayName, dayEvents)}
                          style={{
                            background: "#d9e1f2",
                            border: "1px solid #7f99b8",
                            padding: "3px 2px",
                            color: "#000000",
                            textAlign: "center",
                            verticalAlign: "middle",
                            height: "34px",
                            boxSizing: "border-box",
                            cursor: "pointer",
                            position: "relative",
                          }}
                          title={
                            isCustom && !isHidden
                              ? `Hora fija guardada (${displayTime}). Clic para modificar o volver a automática.`
                              : "Clic para fijar la hora de convocatoria de este día"
                          }
                        >
                          {displayTime ? (
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.15 }}>
                              <span style={{ fontSize: "9px", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.2px" }}>
                                CONVOCATORIA
                              </span>
                              <span style={{ fontSize: "10px", fontWeight: 800, marginTop: "1px", display: "inline-flex", alignItems: "center", gap: "3px" }}>
                                {displayTime}
                                {isCustom && (
                                  <span
                                    className="no-print"
                                    style={{
                                      width: "5px",
                                      height: "5px",
                                      borderRadius: "50%",
                                      background: "#0284c7",
                                      display: "inline-block",
                                    }}
                                    title="Hora guardada permanentemente"
                                  />
                                )}
                              </span>
                            </div>
                          ) : (
                            <div style={{ fontSize: "9px", color: "#64748b", fontStyle: "italic" }}>
                              -
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                )}
              </thead>
              <tbody>
                {Array.from({ length: totalRows }).map((_, rIdx) => (
                  <tr key={rIdx}>
                    {microcicloDays.map((day, dIdx) => {
                      const dayEvents = filteredEventos
                        .filter((e) => e.fecha === day.dateStr)
                        .sort(sortDayEvents);
                      const slots = getDaySlots(dayEvents, totalRows);
                      const ev = slots[rIdx];

                      if (ev) {
                        const colors = getScheduleCellColor(ev);
                        return (
                          <td
                            key={dIdx}
                            onClick={() => handleOpenEditModal(ev)}
                            style={{
                              border: "1px solid #7f99b8",
                              background: colors.bg,
                              color: colors.text,
                              height: totalRows > 4 ? "52px" : "62px",
                              padding: "3px 2px",
                              cursor: "pointer",
                              verticalAlign: "middle",
                              textAlign: "center",
                              boxSizing: "border-box",
                            }}
                            title={`${ev.codigo} - ${ev.nombreCompleto}`}
                          >
                            {renderCellContent(ev)}
                          </td>
                        );
                      }

                      return (
                        <td
                          key={dIdx}
                          onClick={() => handleOpenCreateModal(day.dateStr)}
                          style={{
                            border: "1px solid #b4c6e7",
                            background: "#ffffff",
                            height: totalRows > 4 ? "52px" : "62px",
                            padding: "3px 2px",
                            cursor: "pointer",
                            verticalAlign: "middle",
                            textAlign: "center",
                            boxSizing: "border-box",
                          }}
                          title="Clic para añadir evento"
                        />
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            {/* SECCIÓN INFERIOR OBSERVACIONES DIRECTAS */}
            <div
              className="programacio-obs"
              style={{
                marginTop: "6px",
                padding: "6px 8px",
                border: "1px solid #7f99b8",
                background: "#ffffff",
                color: "#000000",
                boxSizing: "border-box",
                borderRadius: "2px",
              }}
            >
              <div style={{ fontSize: "11.5px", fontWeight: 900, color: "#000000", marginBottom: "3px" }}>
                Observaciones:
              </div>
              <textarea
                value={pdfComment}
                onChange={(e) => {
                  const val = e.target.value;
                  setPdfComment(val);
                  try {
                    localStorage.setItem("programacio_obs_v1", val);
                  } catch (err) {}
                }}
                placeholder="Escribe aquí las observaciones directamente..."
                rows={2}
                style={{
                  width: "100%",
                  fontSize: "11px",
                  fontWeight: 600,
                  lineHeight: 1.35,
                  color: "#000000",
                  border: "none",
                  outline: "none",
                  resize: "vertical",
                  background: "transparent",
                  padding: "0",
                  fontFamily: "inherit",
                  boxSizing: "border-box",
                  minHeight: "36px",
                }}
              />
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VISTA 3: VISTA DE MESOCICLO COMPLETA (SIN TRUNCAR NINGÚN EVENTO)          */}
        {/* ========================================================================= */}
        {viewMode === "mesociclo" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {mesocicloWeeks.map((week) => (
              <div key={`week-${week.weekNum}`} style={{ background: "#f8fafc", borderRadius: "8px", border: "1px solid #cbd5e1", padding: "8px" }}>
                <div style={{ fontSize: "10.5px", fontWeight: 900, color: "#0284c7", textTransform: "uppercase", marginBottom: "6px" }}>
                  📅 Semana #{week.weekNum} del Mesociclo
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "6px" }}>
                  {week.days.map((d) => {
                    const dayEvents = filteredEventos.filter((e) => e.fecha === d.dateStr).sort(sortDayEvents);

                    return (
                      <div
                        key={d.dateStr}
                        onClick={() => {
                          setSelectedDateStr(d.dateStr);
                          setViewMode("dia");
                        }}
                        style={{
                          background: d.isToday ? "#f0f9ff" : "#ffffff",
                          border: d.isToday ? "2px solid #0284c7" : "1px solid #e2e8f0",
                          borderRadius: "6px",
                          padding: "6px",
                          minHeight: "85px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "3px",
                          cursor: "pointer",
                        }}
                      >
                        <div style={{ fontSize: "11px", fontWeight: 900, color: "#0f172a", marginBottom: "2px" }}>
                          {d.dayNum} <small style={{ color: "#64748b", fontWeight: 700 }}>{d.monthShort}</small>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "3px", flex: 1 }}>
                          {dayEvents.map((ev) => {
                            const styleConfig = getEventStyle(ev.codigo, ev.tipoCat);
                            return (
                              <div
                                key={ev.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditModal(ev);
                                }}
                                style={{
                                  fontSize: "9px",
                                  fontWeight: 800,
                                  background: styleConfig.bg,
                                  color: styleConfig.color,
                                  border: `1px solid ${styleConfig.border}`,
                                  borderRadius: "3px",
                                  padding: "2px 4px",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  lineHeight: 1.25,
                                }}
                              >
                                {ev.horaInicio} {ev.codigo} ({ev.nombreCompleto})
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ========================================================================= */}
        {/* VISTA 4: VISTA DE CRONOGRAMA HORARIO (TIMELINE PROPORCIONAL A DURACIÓN)   */}
        {/* ========================================================================= */}
        {viewMode === "cronograma" && (
          <div style={{ overflowX: "auto" }}>
            <div style={{ border: "1px solid #cbd5e1", borderRadius: "8px", background: "#ffffff" }}>
              {/* CABECERA CON DÍAS DEL MICROCICLO */}
              <div style={{ display: "grid", gridTemplateColumns: "70px repeat(7, minmax(130px, 1fr))", borderBottom: "2px solid #cbd5e1", background: "#f8fafc" }}>
                <div style={{ padding: "10px", fontSize: "10px", fontWeight: 900, color: "#64748b", textAlign: "center", borderRight: "1px solid #cbd5e1" }}>
                  HORA
                </div>
                {microcicloDays.map((day) => {
                  const dayEventsSorted = filteredEventos
                    .filter((e) => e.fecha === day.dateStr)
                    .sort(sortDayEvents);
                  const convInfo = resolveConvocatoriaForDate(day.dateStr, dayEventsSorted);
                  return (
                    <div
                      key={day.dateStr}
                      onClick={() => setSelectedDateStr(day.dateStr)}
                      style={{
                        padding: "8px",
                        textAlign: "center",
                        borderRight: "1px solid #e2e8f0",
                        background: day.isToday ? "#e0f2fe" : "transparent",
                        cursor: "pointer",
                      }}
                    >
                      <div style={{ fontSize: "10px", fontWeight: 900, color: day.isToday ? "#0369a1" : "#475569" }}>{day.dayName}</div>
                      <div style={{ fontSize: "15px", fontWeight: 900, color: day.isToday ? "#0284c7" : "#0f172a" }}>{day.dayNum} {day.monthShort}</div>
                      {showConvocatoriaRow && (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            openConvocatoriaModal(day.dateStr, day.dayName, dayEventsSorted);
                          }}
                          style={{
                            marginTop: "4px",
                            padding: "2px 6px",
                            borderRadius: "4px",
                            background: "#d9e1f2",
                            border: "1px solid #7f99b8",
                            fontSize: "9.5px",
                            fontWeight: 800,
                            color: "#0f172a",
                            display: "inline-block",
                            cursor: "pointer",
                          }}
                          title="Clic para fijar la hora de convocatoria de este día"
                        >
                          🔔 {convInfo.displayTime || "Conv. -"}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* CUERPO DEL CRONOGRAMA: HORAS (08:00 A 21:00) + BLOQUES POSICIONADOS */}
              <div style={{ display: "grid", gridTemplateColumns: "70px repeat(7, minmax(130px, 1fr))", position: "relative" }}>
                {/* COLUMNA DE HORAS */}
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {HOUR_SLOTS.map((h) => (
                    <div key={h} style={{ height: `${HOUR_HEIGHT}px`, borderBottom: "1px solid #f1f5f9", borderRight: "1px solid #cbd5e1", padding: "4px 8px", fontSize: "11px", fontWeight: 800, color: "#64748b", textAlign: "right" }}>
                      {h}
                    </div>
                  ))}
                </div>

                {/* COLUMNAS POR DÍA CON EVENTOS POSICIONADOS SEGÚN SU HORA INICIO Y DURACIÓN */}
                {microcicloDays.map((day) => {
                  const dayEvents = filteredEventos.filter((e) => e.fecha === day.dateStr);

                  return (
                    <div
                      key={day.dateStr}
                      style={{
                        position: "relative",
                        borderRight: "1px solid #e2e8f0",
                        background: day.isToday ? "rgba(240, 249, 255, 0.4)" : "transparent",
                      }}
                    >
                      {/* LÍNEAS HORARIAS DE FONDO */}
                      {HOUR_SLOTS.map((h) => (
                        <div key={h} style={{ height: `${HOUR_HEIGHT}px`, borderBottom: "1px solid #f1f5f9" }} />
                      ))}

                      {/* TARJETAS DE EVENTOS POSICIONADAS EXACTAMENTE */}
                      {dayEvents.map((ev) => {
                        const styleConfig = getEventStyle(ev.codigo, ev.tipoCat);
                        const topPx = (timeToMinutesFromStart(ev.horaInicio) / 60) * HOUR_HEIGHT;
                        const heightPx = Math.max(36, (ev.duracionMin / 60) * HOUR_HEIGHT);
                        const horaFinStr = getHoraFinStr(ev.horaInicio, ev.duracionMin);

                        return (
                          <div
                            key={ev.id}
                            onClick={() => handleOpenEditModal(ev)}
                            style={{
                              position: "absolute",
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: "4px",
                              right: "4px",
                              borderRadius: "6px",
                              border: `1.5px solid ${styleConfig.border}`,
                              background: styleConfig.bg,
                              color: styleConfig.color,
                              padding: "4px 6px",
                              boxShadow: "0 2px 5px rgba(0,0,0,0.08)",
                              overflow: "hidden",
                              cursor: "pointer",
                              zIndex: 10,
                              transition: "transform 0.1s ease, box-shadow 0.1s ease",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "2px" }}>
                              <span style={{ fontSize: "9px", fontWeight: 900, background: styleConfig.border, color: "#ffffff", padding: "0 4px", borderRadius: "3px" }}>
                                {ev.codigo}
                              </span>
                              <span style={{ fontSize: "9.5px", fontWeight: 900 }}>
                                ⏰ {ev.horaInicio} - {horaFinStr}
                              </span>
                            </div>

                            <div style={{ fontSize: "10.5px", fontWeight: 900, lineHeight: 1.2, marginTop: "2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {styleConfig.icon} {ev.nombreCompleto}
                            </div>

                            <div style={{ 
                              fontSize: "9.5px", 
                              fontWeight: 800, 
                              lineHeight: 1.2, 
                              margin: "2px 0", 
                              textAlign: "center",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              opacity: 0.9
                            }}>
                              {ev.orientacion ? ev.orientacion.toUpperCase() : (ev.comentario ? ev.comentario.toUpperCase() : " ")}
                            </div>

                            {heightPx > 50 && (
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "9px", opacity: 0.9, marginTop: "1px" }}>
                                <span>📍 {ev.lugar ? ev.lugar.toUpperCase() : ""}</span>
                                <span>⏱️ {ev.duracionMin} min</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

      </main>



      {/* MODAL CONFIGURACIÓN DE EXPORTACIÓN A PDF (1 PÁGINA HORIZONTAL) */}
      {showPdfModal && (
        <div className="no-print" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1100, display: "grid", placeItems: "center", padding: "16px" }}>
          <div style={{ background: "#ffffff", borderRadius: "14px", padding: "20px", maxWidth: "480px", width: "100%", boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "8px", marginBottom: "12px" }}>
              <span style={{ fontSize: "12px", fontWeight: 900, color: "#0284c7", textTransform: "uppercase" }}>📄 Exportar PDF Horizontal (1 Página)</span>
              <button type="button" onClick={() => setShowPdfModal(false)} style={{ border: "none", background: "none", fontSize: "14px", cursor: "pointer", fontWeight: 900 }}>✕</button>
            </div>

            <div style={{ fontSize: "11px", color: "#334155", display: "flex", flexDirection: "column", gap: "10px" }}>
              <p style={{ margin: 0, lineHeight: 1.4 }}>
                Se exportará el calendario en formato <strong>Horizontal (Landscape)</strong> en una sola página, omitiendo botones de navegación y filtros, e incluyendo el <strong>escudo oficial del CE Europa</strong>.
              </p>

              <div>
                <label style={{ fontWeight: 800, display: "block", marginBottom: "4px", color: "#0f172a" }}>
                  📝 Comentario / Observación para el PDF (Opcional):
                </label>
                <textarea
                  value={pdfComment}
                  onChange={(e) => setPdfComment(e.target.value)}
                  placeholder="Escribe aquí observaciones o instrucciones adicionales..."
                  rows={3}
                  style={{
                    width: "100%",
                    padding: "8px",
                    borderRadius: "6px",
                    border: "1px solid #cbd5e1",
                    fontSize: "11px",
                    outline: "none",
                    resize: "vertical",
                  }}
                />
                <span style={{ fontSize: "9.5px", color: "#64748b", fontStyle: "italic", marginTop: "2px", display: "block" }}>
                  Si no escribes comentario, el PDF se exportará limpiamente sin este bloque.
                </span>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "11px", fontWeight: 700, color: "#1e293b", padding: "4px 0" }}>
                <input
                  type="checkbox"
                  checked={hideReadaptaciones}
                  onChange={handleToggleHideReadaptaciones}
                  style={{ width: "16px", height: "16px", accentColor: "#0284c7" }}
                />
                <span>Ocultar eventos de Readaptación en este PDF</span>
              </label>

              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 0", gap: "8px" }}>
                <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer", fontSize: "11px", fontWeight: 700, color: "#1e293b" }}>
                  <input
                    type="checkbox"
                    checked={showConvocatoriaRow}
                    onChange={handleToggleConvocatoriaRow}
                    style={{ width: "16px", height: "16px", accentColor: "#0284c7" }}
                  />
                  <span>Fila de Convocatoria automática</span>
                </label>

                {showConvocatoriaRow && (
                  <select
                    value={convocatoriaOffsetMins}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "custom") {
                        const promptVal = window.prompt("Minutos de antelación:", String(convocatoriaOffsetMins));
                        if (promptVal !== null) {
                          const num = parseInt(promptVal, 10);
                          if (!isNaN(num) && num >= 0) handleChangeConvocatoriaOffset(num);
                        }
                      } else {
                        handleChangeConvocatoriaOffset(Number(val));
                      }
                    }}
                    style={{ fontSize: "11px", padding: "3px 6px", borderRadius: "5px", border: "1px solid #cbd5e1", fontWeight: 800, color: "#0369a1" }}
                  >
                    <option value={15}>15 min antes</option>
                    <option value={20}>20 min antes</option>
                    <option value={30}>30 min antes</option>
                    <option value={45}>45 min antes</option>
                    <option value={60}>60 min antes</option>
                    {![15, 20, 30, 45, 60].includes(convocatoriaOffsetMins) && (
                      <option value={convocatoriaOffsetMins}>{convocatoriaOffsetMins} min antes</option>
                    )}
                    <option value="custom">Otro...</option>
                  </select>
                )}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "16px" }}>
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: "6px", padding: "6px 12px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPdfModal(false);
                  const prevTitle = document.title;
                  const clubClean = (clubConfig?.nombreClub || activeTeam || "CE_Europa").replace(/\s+/g, "_");
                  const fFirst = microcicloDays[0]?.dateStr || "";
                  const fLast = microcicloDays[6]?.dateStr || "";
                  document.title = `Calendario_${clubClean}_${viewMode}_${fFirst}_${fLast}`;

                  // Inyección imperativa directa en <head> para forzar orientación horizontal A4 a nivel de motor de Chrome
                  let forceStyle = document.getElementById("force-landscape-print") as HTMLStyleElement | null;
                  if (!forceStyle) {
                    forceStyle = document.createElement("style");
                    forceStyle.id = "force-landscape-print";
                    document.head.appendChild(forceStyle);
                  }
                  forceStyle.innerHTML = `
                    @page {
                      size: 297mm 210mm !important;
                      size: landscape !important;
                      margin: 5mm 6mm !important;
                    }
                    .programacio-wrapper {
                      width: 100% !important;
                      height: auto !important;
                      max-height: 190mm !important;
                    }
                    .programacio-header {
                      padding: 4px 10px !important;
                      margin-bottom: 2px !important;
                    }
                    .programacio-table th {
                      height: 8mm !important;
                      padding: 3px 2px !important;
                    }
                    .programacio-table td {
                      height: ${totalRows > 4 ? "20mm" : "22mm"} !important;
                      padding: 2px 2px !important;
                    }
                    .convocatoria-row th, .convocatoria-row td {
                      background: #d9e1f2 !important;
                      border: 1px solid #7f99b8 !important;
                      padding: 2px 2px !important;
                      height: 8mm !important;
                      max-height: 8mm !important;
                    }
                    .programacio-obs {
                      margin-top: 5px !important;
                      padding: 2px !important;
                    }
                    .eventos-grid-week {
                      height: 174mm !important;
                      max-height: 174mm !important;
                    }
                    .eventos-day-col {
                      height: 100% !important;
                      min-height: 174mm !important;
                      max-height: 174mm !important;
                    }
                    .eventos-card-list {
                      flex: 1 !important;
                      height: 100% !important;
                    }
                    .eventos-card-item {
                      flex: 1 !important;
                      display: flex !important;
                      flex-direction: column !important;
                      justify-content: space-between !important;
                    }
                    .eventos-empty-day {
                      flex: 1 !important;
                      height: 100% !important;
                    }
                  `;

                  setTimeout(() => {
                    window.print();
                    setTimeout(() => {
                      document.title = prevTitle;
                      const injected = document.getElementById("force-landscape-print");
                      if (injected) injected.remove();
                    }, 2500);
                  }, 200);
                }}
                style={{ background: "#0284c7", color: "#ffffff", border: "none", borderRadius: "6px", padding: "6px 16px", fontSize: "11px", fontWeight: 900, cursor: "pointer", boxShadow: "0 2px 5px rgba(2,132,199,0.3)" }}
              >
                🖨️ Generar / Imprimir PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL UNIFICADO (EDICIÓN DE EVENTO, CONVOCATORIA Y MINUTOS/OBSERVACIONES EN VISTA ÚNICA SCROLLABLE) */}
      {selectedEventDetail && (
        <div className="no-print" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "grid", placeItems: "center", padding: "16px" }}>
          <form
            onSubmit={handleSaveEventEdit}
            style={{
              background: "#ffffff",
              borderRadius: "14px",
              padding: "20px",
              maxWidth: "650px",
              width: "100%",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.25)",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* CABECERA UNIFICADA DEL MODAL CON BOTÓN DE GUARDADO RÁPIDO */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginBottom: "14px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "16px" }}>📝</span>
                <span style={{ fontSize: "14px", fontWeight: 900, color: "#0f172a" }}>
                  Detalles del Evento · {selectedEventDetail.nombreCompleto} ({editCodigo})
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button
                  type="submit"
                  style={{
                    background: "#16a34a",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "6px",
                    padding: "5px 12px",
                    fontSize: "11px",
                    fontWeight: 900,
                    cursor: "pointer",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                  }}
                >
                  💾 Guardar
                </button>
                <button type="button" onClick={() => setSelectedEventDetail(null)} style={{ border: "none", background: "none", fontSize: "16px", cursor: "pointer", fontWeight: 900, color: "#64748b" }}>✕</button>
              </div>
            </div>

            {/* CUERPO UNIFICADO DE SCROLL CON LAS 3 SECCIONES EN ORDEN */}
            <div style={{ display: "flex", flexDirection: "column", gap: "20px", overflowY: "auto", paddingRight: "6px", maxHeight: "calc(90vh - 140px)" }}>
              
              {/* SECCIÓN 1: INFORMACIÓN GENERAL */}
              <div style={{ background: "#f8fafc", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ fontSize: "12px", fontWeight: 900, color: "#0284c7", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "6px" }}>
                  <span>⚙️</span> 1. Información General del Evento
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Categoría General:</label>
                    <select
                      value={editTipoCat}
                      onChange={(e) => {
                        setEditTipoCat(e.target.value);
                        if (e.target.value === "gimnasio") setEditCodigo("Gim");
                        else if (e.target.value === "partido") setEditCodigo("Pa");
                        else if (e.target.value === "charla") setEditCodigo("VD");
                        else setEditCodigo("Co");
                      }}
                      style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }}
                    >
                      <option value="entrenamiento">⚽ Coadyuvante / Campo (Co/Op)</option>
                      <option value="gimnasio">🏋️ Fuerza / Gimnasio (Gim)</option>
                      <option value="partido">🏆 Partido Oficial (Pa/PAL/PAV)</option>
                      <option value="charla">📹 Charla / Vídeo (VD)</option>
                      <option value="readaptacion">🏥 Readaptación (Red)</option>
                      <option value="viaje">🚌 Viaje / Desplazamiento (Vi)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Código Planificación:</label>
                    <input type="text" value={editCodigo} onChange={(e) => setEditCodigo(e.target.value)} placeholder="ej. Co, Op, Gim, Pa" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "3px" }}>
                    <label style={{ fontWeight: 800, fontSize: "11px" }}>Orientación Táctica / Nombre de Sesión:</label>
                    {(editTipoCat === "charla" || /VD|VIDEO/i.test(editCodigo)) && (
                      <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
                        {["ABP", "RIVAL", "PROPIO", "INDIVIDUAL"].map((tag) => {
                          const isSelected = new RegExp(`\\b${tag}\\b`, "i").test(editOrientacion);
                          return (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => {
                                const next = toggleVideoTag(editOrientacion, tag);
                                setEditOrientacion(next);
                              }}
                              style={{
                                background: isSelected ? "#1e3a8a" : "#f1f5f9",
                                color: isSelected ? "#ffffff" : "#475569",
                                border: isSelected ? "1px solid #1e3a8a" : "1px solid #cbd5e1",
                                borderRadius: "4px",
                                padding: "2px 7px",
                                fontSize: "10px",
                                fontWeight: 800,
                                cursor: "pointer",
                                transition: "all 0.15s ease",
                              }}
                              title={`Pulsar para añadir o quitar ${tag}`}
                            >
                              {isSelected ? `✓ ${tag}` : `+ ${tag}`}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => {
                            if (/ABP.*RIVAL|RIVAL.*ABP/i.test(editOrientacion)) {
                              setEditOrientacion("");
                            } else {
                              setEditOrientacion("ABP Y RIVAL");
                            }
                          }}
                          style={{
                            background: /ABP.*RIVAL|RIVAL.*ABP/i.test(editOrientacion) ? "#1e3a8a" : "#e0e7ff",
                            color: /ABP.*RIVAL|RIVAL.*ABP/i.test(editOrientacion) ? "#ffffff" : "#3730a3",
                            border: "1px solid #818cf8",
                            borderRadius: "4px",
                            padding: "2px 7px",
                            fontSize: "10px",
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          {/ABP.*RIVAL|RIVAL.*ABP/i.test(editOrientacion) ? "✓ ABP Y RIVAL" : "+ ABP Y RIVAL"}
                        </button>
                      </div>
                    )}
                  </div>
                  <input type="text" value={editOrientacion} onChange={(e) => setEditOrientacion(e.target.value)} placeholder="ej. ABP, RIVAL, Salida de presión y 5v5" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Fecha:</label>
                    <input type="date" value={editFecha} onChange={(e) => setEditFecha(e.target.value)} style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Hora Inicio:</label>
                    <input type="text" value={editHora} onChange={(e) => setEditHora(e.target.value)} placeholder="HH:MM" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Duración (min):</label>
                    <input type="number" value={editDuracion} onChange={(e) => setEditDuracion(Number(e.target.value))} style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Lugar / Instalación:</label>
                    <input type="text" value={editLugar} onChange={(e) => setEditLugar(e.target.value)} placeholder="Pabellón Principal" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                  <div>
                    <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Carga Estimada:</label>
                    <input type="text" value={editCarga} onChange={(e) => setEditCarga(e.target.value)} placeholder="7.5 AU" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                  </div>
                </div>

                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px", fontSize: "11px" }}>Notas / Comentarios de Sesión:</label>
                  <input type="text" value={editComentario} onChange={(e) => setEditComentario(e.target.value)} placeholder="Notas metodológicas o de sesión" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px", fontSize: "11px" }} />
                </div>
              </div>

              {/* SECCIÓN 2: ASIGNACIÓN / CONVOCATORIA (VACÍA POR DEFECTO HASTA MARCAR) */}
              <div style={{ background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1px solid #cbd5e1", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: "12px", fontWeight: 900, color: "#0369a1", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "6px" }}>
                    <span>👥</span> 2. Convocatoria / Asignación de deportistas ({assignedPlayerIds.length}/{jugadoresList.length})
                  </div>
                  <div style={{ display: "flex", gap: "6px" }}>
                    <button type="button" onClick={handleSelectAllPlayers} style={{ background: "#e0f2fe", color: "#0369a1", border: "none", borderRadius: "4px", padding: "3px 8px", fontSize: "10px", fontWeight: 800, cursor: "pointer" }}>
                      ✅ Todos
                    </button>
                    <button type="button" onClick={handleDeselectAllPlayers} style={{ background: "#fef2f2", color: "#b91c1c", border: "none", borderRadius: "4px", padding: "3px 8px", fontSize: "10px", fontWeight: 800, cursor: "pointer" }}>
                      ❌ Ninguno
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: 700 }}>
                  💡 Selecciona los deportistas asignados a este evento. Al guardar, esta asignación pasará automáticamente a la vista de Planificación.
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
                  {jugadoresList.map((j) => {
                    const isAssigned = assignedPlayerIds.includes(j.id);
                    const posSimplificada = simplifyPosicion(j.posicion);

                    return (
                      <label
                        key={j.id}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "6px 8px",
                          borderRadius: "6px",
                          border: isAssigned ? "1.5px solid #0284c7" : "1px solid #e2e8f0",
                          background: isAssigned ? "#f0f9ff" : "#ffffff",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isAssigned}
                          onChange={() => handleTogglePlayerAssignment(j.id)}
                          style={{ cursor: "pointer" }}
                        />

                        {j.foto_url ? (
                          <img
                            src={j.foto_url || undefined}
                            alt={(j.apodo || j.nombre || "").toUpperCase()}
                            style={{ width: "22px", height: "22px", borderRadius: "50%", objectFit: "cover", border: "1px solid #cbd5e1" }}
                          />
                        ) : (
                          <div
                            style={{
                              width: "22px",
                              height: "22px",
                              borderRadius: "50%",
                              background: isAssigned ? "#0284c7" : "#cbd5e1",
                              color: "#ffffff",
                              fontSize: "9px",
                              fontWeight: 900,
                              display: "grid",
                              placeItems: "center",
                              textTransform: "uppercase",
                            }}
                          >
                            {j.nombre.substring(0, 2)}
                          </div>
                        )}

                        <div style={{ display: "flex", flexDirection: "column" }}>
                          <span style={{ fontSize: "11px", fontWeight: 800, color: "#0f172a" }}>
                            {(j.apodo || j.nombre || "").toUpperCase()} {j.dorsal !== undefined && j.dorsal !== null && j.dorsal !== "" ? `(#${j.dorsal})` : ""}
                          </span>
                          {posSimplificada && (
                            <span style={{ fontSize: "9px", color: "#64748b", fontWeight: 700 }}>
                              {posSimplificada}
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* SECCIÓN 3: MINUTAJE Y OBSERVACIONES POR DEPORTISTA */}
              <div style={{ background: "#fdf4ff", padding: "14px", borderRadius: "10px", border: "1px solid #f5d0fe", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ fontSize: "12px", fontWeight: 900, color: "#7c3aed", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "6px" }}>
                  <span>⏱️</span> 3. Minutos y Observaciones Individuales
                </div>

                {assignedPlayerIds.length === 0 ? (
                  <div style={{ textAlign: "center", padding: "16px", fontSize: "11px", color: "#94a3b8", fontStyle: "italic", background: "#ffffff", borderRadius: "8px", border: "1px dashed #cbd5e1" }}>
                    Sin deportistas convocados. Marca deportistas arriba en la sección 👥 Convocatoria para ajustar sus minutos y observaciones.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {jugadoresList
                      .filter((j) => assignedPlayerIds.includes(j.id))
                      .map((j) => {
                        const currentMins = playerMinutesMap[j.id] ?? editDuracion;
                        const currentComment = playerCommentsMap[j.id] || "";
                        const currentType = playerCommentTypesMap[j.id] || "OTR";
                        const posSimplificada = simplifyPosicion(j.posicion);

                        return (
                          <div
                            key={`min-${j.id}`}
                            style={{
                              background: "#ffffff",
                              borderRadius: "8px",
                              border: "1px solid #cbd5e1",
                              padding: "10px",
                              display: "flex",
                              flexDirection: "column",
                              gap: "8px",
                              boxShadow: "0 1px 3px rgba(0,0,0,0.03)",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                {j.foto_url ? (
                                  <img
                                    src={j.foto_url || undefined}
                                    alt={(j.apodo || j.nombre || "").toUpperCase()}
                                    style={{ width: "24px", height: "24px", borderRadius: "50%", objectFit: "cover", border: "1px solid #cbd5e1" }}
                                  />
                                ) : (
                                  <div
                                    style={{
                                      width: "24px",
                                      height: "24px",
                                      borderRadius: "50%",
                                      background: "#7c3aed",
                                      color: "#ffffff",
                                      fontSize: "10px",
                                      fontWeight: 900,
                                      display: "grid",
                                      placeItems: "center",
                                      textTransform: "uppercase",
                                    }}
                                  >
                                    {j.nombre.substring(0, 2)}
                                  </div>
                                )}
                                <div>
                                  <div style={{ fontSize: "11px", fontWeight: 900, color: "#0f172a" }}>
                                    {(j.apodo || j.nombre || "").toUpperCase()} {j.dorsal !== undefined && j.dorsal !== null && j.dorsal !== "" ? `(#${j.dorsal})` : ""}
                                  </div>
                                  {posSimplificada && <div style={{ fontSize: "9px", color: "#64748b", fontWeight: 700 }}>{posSimplificada}</div>}
                                </div>
                              </div>

                              {(() => {
                                const cod = (editCodigo || selectedEventDetail?.codigo || "").toLowerCase();
                                const isAmistoso = cod === "paam" || (editTipoCat || "").toLowerCase().includes("amistoso") || (selectedEventDetail?.nombreCompleto || "").toLowerCase().includes("amistoso") || (editOrientacion || "").toLowerCase().includes("amistoso") || (editComentario || "").toLowerCase().includes("amistoso");
                                const isRealMatch = (
                                  ["pa", "pal", "pav", "pl", "pv", "cr", "cc", "paam"].includes(cod) ||
                                  (editTipoCat || selectedEventDetail?.tipoCat || "").toLowerCase().includes("partido") ||
                                  (selectedEventDetail?.nombreCompleto || "").toLowerCase().includes("partido") ||
                                  isAmistoso
                                );

                                const currentTit = playerTitularidadMap[j.id] || (currentMins > 45 ? "T" : "S");

                                return (
                                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                                    <label style={{ fontSize: "10.5px", fontWeight: 800, color: "#475569" }}>Minutos:</label>
                                    <input
                                      type="number"
                                      value={currentMins}
                                      onChange={(e) => {
                                        const val = Number(e.target.value);
                                        setPlayerMinutesMap((prev) => ({ ...prev, [j.id]: val }));
                                        // Regla: si acumula >45min automáticamente T, sino S
                                        setPlayerTitularidadMap((prev) => ({
                                          ...prev,
                                          [j.id]: val > 45 ? "T" : "S",
                                        }));
                                      }}
                                      style={{ width: "55px", padding: "3px 5px", borderRadius: "5px", border: "1px solid #7c3aed", fontSize: "11px", fontWeight: 900, textAlign: "center" }}
                                    />
                                    <span style={{ fontSize: "10px", fontWeight: 800, color: "#64748b" }}>min</span>

                                    {/* DESPLEGABLE T / S (TITULAR O SUPLENTE) EN EVENTOS DE PARTIDO */}
                                    {isRealMatch && (
                                      <div style={{ display: "flex", alignItems: "center", gap: "3px", marginLeft: "4px" }}>
                                        <select
                                          value={currentTit}
                                          onChange={(e) => {
                                            const val = e.target.value as "T" | "S";
                                            setPlayerTitularidadMap((prev) => ({ ...prev, [j.id]: val }));
                                          }}
                                          style={{
                                            padding: "3px 6px",
                                            borderRadius: "5px",
                                            border: currentTit === "T" ? "1.5px solid #16a34a" : "1.5px solid #d97706",
                                            background: currentTit === "T" ? "#dcfce7" : "#fef3c7",
                                            color: currentTit === "T" ? "#15803d" : "#b45309",
                                            fontSize: "11px",
                                            fontWeight: 900,
                                            cursor: "pointer",
                                            outline: "none",
                                          }}
                                          title={`Rol en partido: ${currentTit === "T" ? "Titular (>45min o manual)" : "Suplente (<=45min o manual)"}`}
                                        >
                                          <option value="T">T (Titular)</option>
                                          <option value="S">S (Suplente)</option>
                                        </select>
                                      </div>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>

                            <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: "6px", alignItems: "center" }}>
                              <select
                                value={currentType}
                                onChange={(e) => setPlayerCommentTypesMap((prev) => ({ ...prev, [j.id]: e.target.value }))}
                                style={{
                                  padding: "4px",
                                  borderRadius: "5px",
                                  border: "1px solid #cbd5e1",
                                  fontSize: "10px",
                                  fontWeight: 900,
                                  background: "#f8fafc",
                                  color: "#0f172a",
                                }}
                              >
                                {TIPOS_COMENTARIOS_PLANIF.map((t) => (
                                  <option key={t.id} value={t.id}>{t.label}</option>
                                ))}
                              </select>

                              <input
                                type="text"
                                value={currentComment}
                                onChange={(e) => setPlayerCommentsMap((prev) => ({ ...prev, [j.id]: e.target.value }))}
                                placeholder="Añadir comentario / observación para este deportista..."
                                style={{
                                  padding: "5px 8px",
                                  borderRadius: "5px",
                                  border: "1px solid #cbd5e1",
                                  fontSize: "10.5px",
                                  width: "100%",
                                  outline: "none",
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>

            {/* BOTONES INFERIORES ACCIONES DEL MODAL */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid #e2e8f0", paddingTop: "14px", marginTop: "14px" }}>
              <button
                type="button"
                onClick={() => handleDeleteEvent(selectedEventDetail.id, selectedEventDetail.slotIdx, selectedEventDetail.fecha)}
                style={{ background: "#fef2f2", color: "#dc2626", border: "1px solid #fca5a5", borderRadius: "6px", padding: "6px 12px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}
              >
                🗑️ Eliminar Evento
              </button>

              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  type="button"
                  onClick={() => setSelectedEventDetail(null)}
                  style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", color: "#475569", borderRadius: "6px", padding: "6px 12px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  style={{ background: "#0284c7", color: "#ffffff", border: "none", borderRadius: "6px", padding: "6px 16px", fontSize: "11px", fontWeight: 900, cursor: "pointer", boxShadow: "0 2px 5px rgba(2,132,199,0.3)" }}
                >
                  💾 Guardar Cambios
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CREAR NUEVO EVENTO */}
      {showCreateModal && (
        <div className="no-print" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 1000, display: "grid", placeItems: "center", padding: "16px" }}>
          <form onSubmit={handleCreateSubmit} style={{ background: "#ffffff", borderRadius: "12px", padding: "20px", maxWidth: "460px", width: "100%", boxShadow: "0 20px 25px -5px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "8px", marginBottom: "12px" }}>
              <span style={{ fontSize: "12px", fontWeight: 900, color: "#16a34a", textTransform: "uppercase" }}>➕ Nuevo Evento</span>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <button type="submit" style={{ background: "#16a34a", color: "#ffffff", border: "none", borderRadius: "5px", padding: "4px 10px", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}>
                  Guardar
                </button>
                <button type="button" onClick={() => setShowCreateModal(false)} style={{ border: "none", background: "none", fontSize: "14px", cursor: "pointer", fontWeight: 900 }}>✕</button>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "11px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Categoría General:</label>
                  <select value={formTipoCat} onChange={(e) => { setFormTipoCat(e.target.value); if (e.target.value === "gimnasio") setFormCodigo("Gim"); else if (e.target.value === "partido") setFormCodigo("Pa"); else if (e.target.value === "charla") setFormCodigo("VD"); else setFormCodigo("Co"); }} style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }}>
                    <option value="entrenamiento">⚽ Coadyuvante / Campo (Co/Op)</option>
                    <option value="gimnasio">🏋️ Fuerza / Gimnasio (Gim)</option>
                    <option value="partido">🏆 Partido Oficial (Pa/PAL/PAV)</option>
                    <option value="charla">📹 Charla / Vídeo (VD)</option>
                    <option value="readaptacion">🏥 Readaptación (Red)</option>
                    <option value="viaje">🚌 Viaje / Desplazamiento (Vi)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Código Planificación:</label>
                  <input type="text" value={formCodigo} onChange={(e) => setFormCodigo(e.target.value)} placeholder="ej. Co, Op, Gim, Pa" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
              </div>

              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "3px" }}>
                  <label style={{ fontWeight: 800 }}>Orientación Táctica / Notas de Sesión:</label>
                  {(formTipoCat === "charla" || /VD|VIDEO/i.test(formCodigo)) && (
                    <div style={{ display: "flex", gap: "4px", flexWrap: "wrap", alignItems: "center" }}>
                      {["ABP", "RIVAL", "PROPIO", "INDIVIDUAL"].map((tag) => {
                        const isSelected = new RegExp(`\\b${tag}\\b`, "i").test(formOrientacion);
                        return (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => {
                              const next = toggleVideoTag(formOrientacion, tag);
                              setFormOrientacion(next);
                            }}
                            style={{
                              background: isSelected ? "#1e3a8a" : "#f1f5f9",
                              color: isSelected ? "#ffffff" : "#475569",
                              border: isSelected ? "1px solid #1e3a8a" : "1px solid #cbd5e1",
                              borderRadius: "4px",
                              padding: "2px 7px",
                              fontSize: "10px",
                              fontWeight: 800,
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                            }}
                            title={`Pulsar para añadir o quitar ${tag}`}
                          >
                            {isSelected ? `✓ ${tag}` : `+ ${tag}`}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => {
                          if (/ABP.*RIVAL|RIVAL.*ABP/i.test(formOrientacion)) {
                            setFormOrientacion("");
                          } else {
                            setFormOrientacion("ABP Y RIVAL");
                          }
                        }}
                        style={{
                          background: /ABP.*RIVAL|RIVAL.*ABP/i.test(formOrientacion) ? "#1e3a8a" : "#e0e7ff",
                          color: /ABP.*RIVAL|RIVAL.*ABP/i.test(formOrientacion) ? "#ffffff" : "#3730a3",
                          border: "1px solid #818cf8",
                          borderRadius: "4px",
                          padding: "2px 7px",
                          fontSize: "10px",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        {/ABP.*RIVAL|RIVAL.*ABP/i.test(formOrientacion) ? "✓ ABP Y RIVAL" : "+ ABP Y RIVAL"}
                      </button>
                    </div>
                  )}
                </div>
                <input type="text" value={formOrientacion} onChange={(e) => setFormOrientacion(e.target.value)} placeholder="ej. ABP, RIVAL, Salida de presión..." style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px" }}>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Fecha:</label>
                  <input type="date" value={formFecha} onChange={(e) => setFormFecha(e.target.value)} style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Hora Inicio:</label>
                  <input type="text" value={formHora} onChange={(e) => setFormHora(e.target.value)} placeholder="HH:MM" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Duración (min):</label>
                  <input type="number" value={formDuracion} onChange={(e) => setFormDuracion(Number(e.target.value))} style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Lugar / Instalación:</label>
                  <input type="text" value={formLugar} onChange={(e) => setFormLugar(e.target.value)} placeholder="Pabellón Principal" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
                <div>
                  <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Carga Estimada:</label>
                  <input type="text" value={formCarga} onChange={(e) => setFormCarga(e.target.value)} placeholder="7.5 AU" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
                </div>
              </div>

              <div>
                <label style={{ fontWeight: 800, display: "block", marginBottom: "3px" }}>Comentarios / Notas:</label>
                <input type="text" value={formComentario} onChange={(e) => setFormComentario(e.target.value)} placeholder="Notas metodológicas o de sesión" style={{ width: "100%", padding: "6px", border: "1px solid #cbd5e1", borderRadius: "6px" }} />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "18px" }}>
              <button type="button" onClick={() => setShowCreateModal(false)} style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: "6px", padding: "6px 12px", fontSize: "11px", fontWeight: 800, cursor: "pointer" }}>Cancelar</button>
              <button type="submit" style={{ background: "#16a34a", color: "#ffffff", border: "none", borderRadius: "6px", padding: "6px 14px", fontSize: "11px", fontWeight: 900, cursor: "pointer" }}>Guardar Evento</button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDITOR DE HORA DE CONVOCATORIA (PERSISTENTE EN BBDD) */}
      {convocatoriaModalDay && (() => {
        const normalizeTimeInput = (raw: string) => {
          const t = raw.trim();
          const m = t.match(/^(\d{1,2})[:.](\d{2})$/);
          if (m) {
            const hh = String(Math.min(23, parseInt(m[1], 10))).padStart(2, "0");
            const mm = String(Math.min(59, parseInt(m[2], 10))).padStart(2, "0");
            return `${hh}:${mm}`;
          }
          return t;
        };

        const computeDiffMinsFromFirstSession = (): number | null => {
          if (!convocatoriaModalDay.firstSessionHora) return null;
          const norm = normalizeTimeInput(convocatoriaInputVal);
          const mIn = norm.match(/^(\d{2}):(\d{2})/);
          const mSess = convocatoriaModalDay.firstSessionHora.trim().match(/^(\d{1,2}):(\d{2})/);
          if (!mIn || !mSess) return null;
          const inTotal = parseInt(mIn[1], 10) * 60 + parseInt(mIn[2], 10);
          const sessTotal = parseInt(mSess[1], 10) * 60 + parseInt(mSess[2], 10);
          const diff = sessTotal - inTotal;
          if (diff >= 0 && diff <= 240) return diff;
          return null;
        };

        const diffMins = computeDiffMinsFromFirstSession();

        const handleSubmitConvocatoria = (e: React.FormEvent) => {
          e.preventDefault();
          const normalized = normalizeTimeInput(convocatoriaInputVal);
          handleSetCustomConvocatoria(convocatoriaModalDay.dateStr, normalized);
          setConvocatoriaModalDay(null);
        };

        return (
          <div
            className="no-print"
            onClick={() => setConvocatoriaModalDay(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.55)",
              backdropFilter: "blur(3px)",
              zIndex: 1100,
              display: "grid",
              placeItems: "center",
              padding: "16px",
            }}
          >
            <form
              onSubmit={handleSubmitConvocatoria}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: "#ffffff",
                borderRadius: "14px",
                padding: "18px 20px",
                maxWidth: "410px",
                width: "100%",
                boxShadow: "0 20px 35px -5px rgba(0,0,0,0.25)",
                border: "1px solid #cbd5e1",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "10px", marginBottom: "14px" }}>
                <div>
                  <div style={{ fontSize: "10px", fontWeight: 900, color: "#0284c7", textTransform: "uppercase", letterSpacing: "0.4px" }}>
                    🔔 Hora de Convocatoria · Guardado Permanente
                  </div>
                  <div style={{ fontSize: "14px", fontWeight: 900, color: "#0f172a", marginTop: "2px" }}>
                    {convocatoriaModalDay.dayName} ({convocatoriaModalDay.dateStr})
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConvocatoriaModalDay(null)}
                  style={{ border: "none", background: "#f1f5f9", borderRadius: "6px", width: "28px", height: "28px", fontSize: "14px", cursor: "pointer", fontWeight: 900, color: "#475569" }}
                >
                  ✕
                </button>
              </div>

              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", fontSize: "11px", fontWeight: 800, color: "#334155", marginBottom: "5px" }}>
                  Hora (ej. 09:30) o nota breve (ej. 09:30 Aeropuerto):
                </label>
                <input
                  type="text"
                  autoFocus
                  value={convocatoriaInputVal}
                  onChange={(e) => setConvocatoriaInputVal(e.target.value)}
                  placeholder="09:30"
                  style={{
                    width: "100%",
                    padding: "9px 12px",
                    borderRadius: "8px",
                    border: "2px solid #0284c7",
                    fontSize: "15px",
                    fontWeight: 900,
                    color: "#0f172a",
                    textAlign: "center",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />
                {convocatoriaModalDay.firstSessionHora && (
                  <div style={{ fontSize: "10.5px", color: "#64748b", marginTop: "5px", textAlign: "center" }}>
                    Primera sesión del día: <strong style={{ color: "#0f172a" }}>{convocatoriaModalDay.firstSessionHora}</strong>
                    {diffMins !== null && (
                      <span> · ({diffMins} min antes)</span>
                    )}
                  </div>
                )}
              </div>

              {/* ACCESOS RÁPIDOS DE ANTELACIÓN SI HAY PRIMERA SESIÓN */}
              {convocatoriaModalDay.firstSessionHora && (
                <div style={{ marginBottom: "14px" }}>
                  <div style={{ fontSize: "10px", fontWeight: 800, color: "#64748b", marginBottom: "5px", textTransform: "uppercase" }}>
                    Atajos respecto a las {convocatoriaModalDay.firstSessionHora}:
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "5px" }}>
                    {[15, 20, 30, 45, 60, 90].map((m) => {
                      const tCalc = getConvocatoriaTime(convocatoriaModalDay.firstSessionHora, m);
                      const isSel = normalizeTimeInput(convocatoriaInputVal) === tCalc;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setConvocatoriaInputVal(tCalc)}
                          style={{
                            padding: "4px 8px",
                            borderRadius: "6px",
                            border: isSel ? "1.5px solid #0284c7" : "1px solid #cbd5e1",
                            background: isSel ? "#e0f2fe" : "#f8fafc",
                            color: isSel ? "#0369a1" : "#334155",
                            fontSize: "10.5px",
                            fontWeight: 800,
                            cursor: "pointer",
                          }}
                        >
                          -{m}m ({tCalc})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* BOTONES PRINCIPALES DE GUARDADO */}
              <div style={{ display: "flex", flexDirection: "column", gap: "7px" }}>
                <button
                  type="submit"
                  style={{
                    width: "100%",
                    background: "linear-gradient(135deg, #0284c7, #1e3a8a)",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    padding: "9px 14px",
                    fontSize: "12px",
                    fontWeight: 900,
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(2,132,199,0.3)",
                  }}
                >
                  💾 Guardar hora para este día
                </button>

                {diffMins !== null && diffMins !== convocatoriaOffsetMins && (
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = normalizeTimeInput(convocatoriaInputVal);
                      handleSetCustomConvocatoria(convocatoriaModalDay.dateStr, normalized, diffMins);
                      setConvocatoriaModalDay(null);
                    }}
                    style={{
                      width: "100%",
                      background: "#f0fdf4",
                      color: "#166534",
                      border: "1px solid #86efac",
                      borderRadius: "8px",
                      padding: "7px 12px",
                      fontSize: "11px",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    ⚡ Guardar y usar -{diffMins} min como predeterminado global
                  </button>
                )}

                {convocatoriaInputVal.trim() !== "" && (
                  <button
                    type="button"
                    onClick={() => {
                      const normalized = normalizeTimeInput(convocatoriaInputVal);
                      const weekDatesWithEvents = microcicloDays
                        .filter((d) =>
                          d.dateStr === convocatoriaModalDay.dateStr ||
                          filteredEventos.some((ev) => ev.fecha === d.dateStr)
                        )
                        .map((d) => d.dateStr);
                      handleApplyConvocatoriaToWeek(weekDatesWithEvents, normalized);
                      setConvocatoriaModalDay(null);
                    }}
                    style={{
                      width: "100%",
                      background: "#eff6ff",
                      color: "#1e40af",
                      border: "1px solid #bfdbfe",
                      borderRadius: "8px",
                      padding: "7px 12px",
                      fontSize: "11px",
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    📅 Aplicar &quot;{normalizeTimeInput(convocatoriaInputVal)}&quot; a los días con sesión de esta semana
                  </button>
                )}
              </div>

              {/* ACCIONES SECUNDARIAS: AUTOMÁTICA / QUITAR */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", marginTop: "12px", paddingTop: "10px", borderTop: "1px solid #e2e8f0" }}>
                <button
                  type="button"
                  onClick={() => {
                    handleSetCustomConvocatoria(convocatoriaModalDay.dateStr, "");
                    setConvocatoriaModalDay(null);
                  }}
                  style={{
                    background: "#f1f5f9",
                    color: "#334155",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "10.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                  title="Eliminar hora manual y volver al cálculo automático"
                >
                  ↺ Automática {convocatoriaModalDay.autoTime ? `(${convocatoriaModalDay.autoTime})` : ""}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleSetCustomConvocatoria(convocatoriaModalDay.dateStr, "__NONE__");
                    setConvocatoriaModalDay(null);
                  }}
                  style={{
                    background: "#fef2f2",
                    color: "#dc2626",
                    border: "1px solid #fecaca",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "10.5px",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                  title="Ocultar convocatoria en este día"
                >
                  🚫 Quitar de este día
                </button>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
}
