import {
	AdminService,
	AuthService,
	BookmarksService,
	CommentsService,
	FeedService,
	FollowsService,
	LikesService,
	NotificationsService,
	PostsService,
	SearchService,
	UsersService,
} from "@chirp/proto";
import { Server, ServerCredentials } from "@grpc/grpc-js";
import { adaptService } from "@protobuf-ts/grpc-backend";
import type { ServiceType } from "@protobuf-ts/runtime-rpc";
import { adminHandler } from "./handlers/admin.handler";
import { authHandler } from "./handlers/auth.handler";
import { bookmarksHandler } from "./handlers/bookmarks.handler";
import { commentsHandler } from "./handlers/comments.handler";
import { feedHandler } from "./handlers/feed.handler";
import { followsHandler } from "./handlers/follows.handler";
import { likesHandler } from "./handlers/likes.handler";
import { notificationsHandler } from "./handlers/notifications.handler";
import { postsHandler } from "./handlers/posts.handler";
import { searchHandler } from "./handlers/search.handler";
import { usersHandler } from "./handlers/users.handler";
import { wrapGrpcService } from "./wrap-grpc-service";

function registerService(server: Server, service: ServiceType, impl: object) {
	server.addService(...adaptService(service, wrapGrpcService(service, impl)));
}

export function startGrpcServer(port: number): Promise<Server> {
	const server = new Server();

	registerService(server, AuthService, authHandler);
	registerService(server, PostsService, postsHandler);
	registerService(server, CommentsService, commentsHandler);
	registerService(server, LikesService, likesHandler);
	registerService(server, FollowsService, followsHandler);
	registerService(server, FeedService, feedHandler);
	registerService(server, SearchService, searchHandler);
	registerService(server, UsersService, usersHandler);
	registerService(server, AdminService, adminHandler);
	registerService(server, NotificationsService, notificationsHandler);
	registerService(server, BookmarksService, bookmarksHandler);

	return new Promise((resolve, reject) => {
		server.bindAsync(`0.0.0.0:${port}`, ServerCredentials.createInsecure(), (error, boundPort) => {
			if (error) {
				console.error("Failed to bind gRPC server:", error);
				reject(error);
				return;
			}
			console.log(`   gRPC server bound to port ${boundPort}`);
			resolve(server);
		});
	});
}
