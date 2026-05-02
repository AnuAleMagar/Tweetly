import { getRequestTraceContext } from "./trace-context";

export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_ORDER: Record<LogLevel, number> = {
	debug: 10,
	info: 20,
	warn: 30,
	error: 40,
};

function envLevel(): LogLevel {
	const v = (process.env.LOG_LEVEL || "info").toLowerCase();
	if (v === "debug" || v === "warn" || v === "error") return v;
	return "info";
}

function shouldLog(level: LogLevel): boolean {
	return LEVEL_ORDER[level] >= LEVEL_ORDER[envLevel()];
}

function baseFields(): Record<string, string | undefined> {
	const trace = getRequestTraceContext();
	return {
		traceId: trace?.traceId,
		grpcMethod: trace?.grpcMethod,
	};
}

/**
 * One JSON object per line — suitable for production log aggregation.
 */
export function logStructured(level: LogLevel, fields: Record<string, unknown>): void {
	if (!shouldLog(level)) return;
	const line = JSON.stringify({
		level,
		ts: new Date().toISOString(),
		...baseFields(),
		...fields,
	});
	if (level === "error") console.error(line);
	else if (level === "warn") console.warn(line);
	else console.log(line);
}

export const log = {
	debug: (fields: Record<string, unknown>) => logStructured("debug", fields),
	info: (fields: Record<string, unknown>) => logStructured("info", fields),
	warn: (fields: Record<string, unknown>) => logStructured("warn", fields),
	error: (fields: Record<string, unknown>) => logStructured("error", fields),
};
