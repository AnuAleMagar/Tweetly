/**
 * Application errors with an explicit gRPC status mapping (protobuf-ts / grpc-js status **name**).
 * @see https://grpc.io/docs/guides/status-codes/
 */
export type GrpcStatusName =
	| "OK"
	| "CANCELLED"
	| "UNKNOWN"
	| "INVALID_ARGUMENT"
	| "DEADLINE_EXCEEDED"
	| "NOT_FOUND"
	| "ALREADY_EXISTS"
	| "PERMISSION_DENIED"
	| "RESOURCE_EXHAUSTED"
	| "FAILED_PRECONDITION"
	| "ABORTED"
	| "OUT_OF_RANGE"
	| "UNIMPLEMENTED"
	| "INTERNAL"
	| "UNAVAILABLE"
	| "DATA_LOSS"
	| "UNAUTHENTICATED";

export class AppError extends Error {
	readonly grpcCode: GrpcStatusName;
	readonly meta?: Record<string, string>;

	constructor(message: string, grpcCode: GrpcStatusName, meta?: Record<string, string>) {
		super(message);
		this.name = "AppError";
		this.grpcCode = grpcCode;
		this.meta = meta;
	}

	static unauthenticated(message = "Unauthenticated"): AppError {
		return new AppError(message, "UNAUTHENTICATED");
	}

	static permissionDenied(message = "Permission denied"): AppError {
		return new AppError(message, "PERMISSION_DENIED");
	}

	static notFound(message: string): AppError {
		return new AppError(message, "NOT_FOUND");
	}

	static invalidArgument(message: string): AppError {
		return new AppError(message, "INVALID_ARGUMENT");
	}

	static failedPrecondition(message: string): AppError {
		return new AppError(message, "FAILED_PRECONDITION");
	}

	static alreadyExists(message: string): AppError {
		return new AppError(message, "ALREADY_EXISTS");
	}

	static internal(message = "Internal server error"): AppError {
		return new AppError(message, "INTERNAL");
	}
}
