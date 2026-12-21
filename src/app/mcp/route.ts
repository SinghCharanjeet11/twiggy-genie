import { getDb } from "@/db/client";
import { serviceConfig } from "@/lib/config";
import { createTwiggyMcpHandler } from "@/mcp/handler";

/** Remote MCP endpoint (Streamable HTTP). Authorization: Bearer <token>. */
const handle = createTwiggyMcpHandler({ db: getDb, config: serviceConfig });

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
