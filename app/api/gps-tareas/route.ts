import { NextResponse } from "next/server";
import { getGpsTareasFromSheet } from "@/app/actions";

export async function GET() {
  const data = await getGpsTareasFromSheet();
  return NextResponse.json(data || {});
}
