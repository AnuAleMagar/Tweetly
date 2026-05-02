import { AsyncLocalStorage } from "node:async_hooks";

export interface RequestTraceContext {
	traceId: string;
	grpcMethod: string;
}

const storage = new AsyncLocalStorage<RequestTraceContext>();

export function getRequestTraceContext(): RequestTraceContext | undefined {
	return storage.getStore();
}

export function runWithRequestTrace<T>(ctx: RequestTraceContext, fn: () => T): T {
	return storage.run(ctx, fn);
}
