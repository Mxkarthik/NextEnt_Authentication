
import { createRedis } from "../config/redis.js";

import {
    createUserModel
} from "../models/user.model.js";

import {
    createSessionModel
} from "../models/session.model.js";

import {
    createPasswordService
} from "../core/security/password.service.js";

import {
    createTokenService
} from "../core/security/token.service.js";

import {
    createRateLimitService
} from "../core/security/rateLimit.service.js";

import {
    createUserRepository
} from "../modules/auth/user.repository.js";

import {
    createSessionRepository
} from "../modules/auth/session.repository.js";

import {
    createAuthService
} from "../modules/auth/auth.service.js";
import { createAuthenticate } from "../middleware/authenticate.js";


export async function createAuthRuntime({

    config,

    logger,

    database

}) {

    const redis = createRedis(config, logger);

    try {

        await redis.connect();


        // Database models
        const User = createUserModel(
            database.connection
        );

        const Session = createSessionModel(
            database.connection
        );


        // Repositories
        const userRepository =
            createUserRepository(User);

        const sessionRepository =
            createSessionRepository(Session);


        // Security services
        const passwordService =
            createPasswordService(config);

        const tokenService =
            createTokenService(config);

        const rateLimitService =
            createRateLimitService(redis);


        // Authentication business logic
        const authService =
            await createAuthService({

                userRepository,

                sessionRepository,

                passwordService,

                tokenService
            });


        logger.info({

            event: "AUTH_RUNTIME_INITIALIZED"

        }, "Authentication runtime initialized");


        return Object.freeze({

            authService,
            authenticate: createAuthenticate(authService),

            rateLimitService,

            isReady: redis.isReady,

            close: redis.close
        });

    } catch {

        redis.close();

        throw new Error(
            "Authentication runtime initialization failed"
        );
    }
}
