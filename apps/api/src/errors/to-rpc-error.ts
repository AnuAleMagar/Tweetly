import { RpcError } from "@protobuf-ts/runtime-rpc";
import { AppError, type GrpcStatusName } from "./app-error";

export const TRACE_METADATA_KEY = "x-trace-id";

function mergeMeta(traceId: string, extra?: Record<string, string>): Record<string, string> {
	return { [TRACE_METADATA_KEY]: traceId, ...extra };
}

/**
 * Maps legacy `Error` messages from services/handlers to reasonable gRPC codes
 * without changing every throw site in one pass.
 */
function inferGrpcCode(message: string): { code: GrpcStatusName; publicMessage: string } {
	const m = message.toLowerCase();

	if (
		/invalid or expired session|invalid token/.test(m) ||
		m.includes("authentication required") ||
		/^unauthorized$/i.test(message.trim())
	) {
		return { code: "UNAUTHENTICATED", publicMessage: message };
	}

	if (
		m.includes("admin access required") ||
		m.includes("super admin access required") ||
		m.includes("access denied") ||
		m.includes("account banned") ||
		m.includes("you can only") ||
		m.includes("cannot ban admin") ||
		m.includes("cannot delete admin")
	) {
		return { code: "PERMISSION_DENIED", publicMessage: message };
	}

	if (/not found/i.test(message)) {
		return { code: "NOT_FOUND", publicMessage: message };
	}

	if (
		m.includes("already exists") ||
		m.includes("already taken") ||
		message.includes("User with this email already exists") ||
		message.includes("Username already taken")
	) {
		return { code: "ALREADY_EXISTS", publicMessage: message };
	}

	if (
		m.includes("cannot follow yourself") ||
		m.includes("cannot reply to a reply") ||
		m.includes("edit window has expired") ||
		m.includes("invalid email or password")
	) {
		return { code: "FAILED_PRECONDITION", publicMessage: message };
	}

	if (
		m.includes("required") ||
		m.includes("must be") ||
		m.includes("characters or less") ||
		m.includes("invalid role")
	) {
		return { code: "INVALID_ARGUMENT", publicMessage: message };
	}

	return { code: "INTERNAL", publicMessage: "Internal server error" };
}

export function toRpcError(error: unknown, traceId: string): RpcError {
	const meta = mergeMeta(traceId);

	if (error instanceof RpcError) {
		return new RpcError(error.message, error.code, { ...error.meta, ...meta });
	}

	if (error instanceof AppError) {
		return new RpcError(error.message, error.grpcCode, mergeMeta(traceId, error.meta));
	}

	if (error instanceof Error) {
		const { code, publicMessage } = inferGrpcCode(error.message);
		return new RpcError(publicMessage, code, meta);
	}

	return new RpcError("Internal server error", "INTERNAL", meta);
}
