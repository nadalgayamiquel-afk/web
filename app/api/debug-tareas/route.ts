import { NextResponse } from "next/server";
import { getExternalLinksBBDD } from "@/app/actions";

export async function GET() {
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
    const resObj: any = await new Promise((resolve, reject) => {
      const go = (u: string, hops = 0) => {
        if (hops > 5) return resolve({ status: -1, text: "too many redirects" });
        https
          .get(u, (res: any) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
              return go(res.headers.location, hops + 1);
            }
            let data = "";
            res.setEncoding("utf8");
            res.on("data", (c: string) => (data += c));
            res.on("end", () => resolve({ status: res.statusCode, text: data }));
          })
          .on("error", reject);
      };
      go(url);
    });

    const lines = String(resObj.text || "").split(/\r?\n/).filter(Boolean);
    return NextResponse.json({
      url,
      status: resObj.status,
      totalLines: lines.length,
      header: lines[0]?.slice(0, 200),
      row1: lines[1]?.slice(0, 200),
    });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "error" }, { status: 500 });
  }
}
