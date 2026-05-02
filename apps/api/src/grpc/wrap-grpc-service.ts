import { randomUUID } from "node:crypto";
import type { ServerCallContextController, ServiceType } from "@protobuf-ts/runtime-rpc";
import { TRACE_METADATA_KEY, toRpcError } from "../errors/to-rpc-error";
import { log } from "../observability/logger";
import { type RequestTraceContext, runWithRequestTrace } from "../observability/trace-context";

function readTraceId(headers: Readonly<Record<string, unknown>>): string | undefined {
	const raw = headers[TRACE_METADATA_KEY];
	if (typeof raw === "string" && raw.trim().length > 0) {
		return raw.trim();
	}
	if (Array.isArray(raw) && typeof raw[0] === "string" && raw[0].trim().length > 0) {
		return raw[0].trim();
	}
	return undefined;
}

/**
 * Wraps a protobuf-ts service implementation for production gRPC:
 * - Generates or accepts `x-trace-id` (request header → response trailers + error metadata)
 * - Runs handlers inside AsyncLocalStorage for service-layer access via {@link getRequestTraceContext}
 * - Structured request / completion / error logs
 * - Converts thrown errors to {@link RpcError} with gRPC status codes
 *
 * Unit tests call handler modules directly without context — they bypass this wrapper (see `server.ts`).
 */
export function wrapGrpcService<T extends object>(service: ServiceType, impl: T): T {
	const wrapped = {} as T;
	const serviceName = service.typeName;

	for (const key of Object.keys(impl as object)) {
		const methodName = key;
		const original = impl[methodName as keyof T];
		if (typeof original !== "function") {
			(wrapped as Record<string, unknown>)[methodName] = original;
			continue;
		}

		(wrapped as Record<string, unknown>)[methodName] = async function grpcMethodWrapper(
			request: unknown,
			context?: ServerCallContextController,
		) {
			if (!context?.headers) {
				return (original as (req: unknown, ctx?: unknown) => unknown).call(impl, request, context);
			}

			const traceId =
				readTraceId(context.headers as Readonly<Record<string, unknown>>) ?? randomUUID();
			context.trailers[TRACE_METADATA_KEY] = traceId;

			const traceCtx: RequestTraceContext = {
				traceId,
				grpcMethod: `${serviceName}/${methodName}`,
			};

			const start = Date.now();

			return runWithRequestTrace(traceCtx, async () => {
				log.info({
					event: "grpc.request",
					method: traceCtx.grpcMethod,
				});

				try {
					const result = await (original as (req: unknown, ctx?: unknown) => Promise<unknown>).call(
						impl,
						request,
						context,
					);
					log.info({
						event: "grpc.response",
						method: traceCtx.grpcMethod,
						durationMs: Date.now() - start,
					});
					return result;
				} catch (error) {
					const rpc = toRpcError(error, traceId);
					log.error({
						event: "grpc.error",
						method: traceCtx.grpcMethod,
						durationMs: Date.now() - start,
						rpcCode: rpc.code,
						message: rpc.message,
					});
					throw rpc;
				}
			});
		};
	}

	return wrapped;
}
