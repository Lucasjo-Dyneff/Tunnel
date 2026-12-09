import { NextResponse, type NextRequest } from "next/server";
import { getCustomerByAddr } from "@/services/customer.service";
import { ApiError } from "@/services/http";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (address.length < 3 || address.length > 200) {
    return NextResponse.json(
      { success: false, message: "Adresse invalide" },
      { status: 400 },
    );
  }

  try {
    const result = await getCustomerByAddr(address);
    return NextResponse.json(result, { status: result.success ? 200 : 404 });
  } catch (error) {
    console.error(error);
    const status =
      error instanceof ApiError && error.status ? error.status : 502;
    return NextResponse.json(
      { success: false, message: "Recherche du client indisponible" },
      { status: status >= 500 ? 502 : status },
    );
  }
}
