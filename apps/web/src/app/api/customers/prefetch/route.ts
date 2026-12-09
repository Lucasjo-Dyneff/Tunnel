import { NextResponse, type NextRequest } from "next/server";
import { prefetchCustomers } from "@/services/customer.service";

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as {
    postcode?: unknown;
    city?: unknown;
  } | null;
  const postcode = typeof body?.postcode === "string" ? body.postcode : "";
  const city = typeof body?.city === "string" ? body.city.trim() : "";
  if (!/^\d{5}$/.test(postcode) || city.length < 1 || city.length > 100) {
    return NextResponse.json({ message: "Zone invalide" }, { status: 400 });
  }

  try {
    await prefetchCustomers(postcode, city);
  } catch (error) {
    // Simple optimisation : un échec ne doit rien bloquer côté navigateur
    console.error(error);
  }
  return new NextResponse(null, { status: 204 });
}
