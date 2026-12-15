import { NextResponse } from "next/server";
import { getExternalLinksBBDD } from "@/app/actions";

export const dynamic = "force-dynamic";

export async function GET() {
  const result: Record<string, string[]> = {};
  try {
    let url = "https://docs.google.com/spreadsheets/d/1Q_jYilNR1KQk3YSmugbYXbeW8xdWUqQlWtcDJ2Np9JA/export?format=csv&gid=0";
    try {
      const extLinks = await getExternalLinksBBDD();
      if (extLinks?.gps?.url) {
        const m = extLinks.gps.url.trim().match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
        if (m) url = `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=0`;
      }
    } catch {}

    const https = require("https");
    const csvText: string = await new Promise((resolve, reject) => {
      const go = (u: string, hops = 0) => {
        if (hops > 5) return resolve("");
        https
          .get(u, (res: any) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              return go(res.headers.location, hops + 1);
            }
            if (res.statusCode !== 200) return resolve("");
            let data = "";
            res.setEncoding("utf8");
            res.on("data", (c: string) => (data += c));
            res.on("end", () => resolve(data));
          })
          .on("error", reject);
      };
      go(url);
    });

    const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
    const parseCsvLine = (line: string): string[] => {
      const out: string[] = [];
      let cur = "";
      let inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQ = !inQ;
        else if (ch === "," && !inQ) {
          out.push(cur.trim());
          cur = "";
        } else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };

    const toIso = (raw: string): string => {
      const s = raw.trim().split(" ")[0].split("T")[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
      const parts = s.split(/[\/\-\.]/);
      if (parts.length === 3) {
        const p1 = parseInt(parts[0], 10);
        const p2 = parseInt(parts[1], 10);
        let p3 = parseInt(parts[2], 10);
        if (p3 < 100) p3 += 2000;
        if (p3 > 2000) {
          if (p1 > 12) return `${p3}-${String(p2).padStart(2, "0")}-${String(p1).padStart(2, "0")}`;
          if (p2 > 12) return `${p3}-${String(p1).padStart(2, "0")}-${String(p2).padStart(2, "0")}`;
          return `${p3}-${String(p2).padStart(2, "0")}-${String(p1).padStart(2, "0")}`;
        }
      }
      return "";
    };

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const tarea = (cols[8] || "").trim();
      const rawFecha = (cols[9] || "").trim();
      const jugador = (cols[12] || "").trim();
      if (!tarea || !rawFecha || !jugador) continue;
      const tLow = tarea.toLowerCase();
      if (tLow === "total" || tLow === "session" || tLow === "sesión" || tLow === "full") continue;
      const iso = toIso(rawFecha);
      if (!iso) continue;
      const key = `${iso}_${jugador.toLowerCase()}`;
      if (!result[key]) result[key] = [];
      if (!result[key].includes(tarea)) result[key].push(tarea);
    }
  } catch {}

  return NextResponse.json(result);
}
