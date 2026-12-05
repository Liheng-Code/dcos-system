import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json([]);
}

export async function POST() {
  return NextResponse.json({ error: "Sector required" }, { status: 400 });
}

export async function PUT() {
  return NextResponse.json({ error: "Sector required" }, { status: 400 });
}

export async function DELETE() {
  return NextResponse.json({ error: "Sector required" }, { status: 400 });
}
