import type { ServiceConfig } from "@/core/services/context";
import { env } from "./env";

/** The one place runtime switches enter core. Core never reads process.env itself. */
export function serviceConfig(): ServiceConfig {
  const e = env();
  return { simSpeed: e.SIM_SPEED, enforceOpenHours: e.ENFORCE_OPEN_HOURS, now: () => new Date() };
}
