import { NextResponse, type NextRequest } from "next/server";
import { loadCustomer } from "@/core/services/context";
import { listRecentOrders } from "@/core/services/orders";
import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { apiError, requireCaller } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const db = getDb();
    const { userId } = await requireCaller(req, db);
    const customer = await loadCustomer(db, userId);
    return NextResponse.json({ orders: await listRecentOrders(db, customer, 10, serviceConfig()) });
  } catch (err) {
    return apiError(err);
  }
}
