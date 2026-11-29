
import { randomBytes } from "node:crypto";

import {
    AppError
} from "../../core/errors/AppError.js";

import {
    ROLE_VALUES
} from "../../core/security/roles.js";

import {
    SESSION_TTL_MS
} from "../../core/security/session.constants.js";

import {
    ACCESS_TOKEN_TTL,
    invalidAccessToken
} from "../../core/security/token.service.js";

import {
    generateRefreshToken
} from "../../core/security/refreshToken.service.js";

import {
    validateLogin
} from "./auth.validation.js";


const SUPPORTED_HASH_PATTERN =
    /^\$2[ab]\$(10|11|12|13|14)\$[./A-Za-z0-9]{53}$/;


function hasUsablePasswordHash(user) {

    return (

        typeof user?.passwordHash === "string" &&

        user.passwordHash.length === 60 &&

        SUPPORTED_HASH_PATTERN.test(
            user.passwordHash
        )
    );
}


function invalidCredentials() {

    return new AppError(

        401,

        "INVALID_CREDENTIALS",

        "Invalid email or password"
    );
}


function serializeUser(user) {

    return {

        id: user._id.toString(),

        fullName: user.fullName,

        email: user.email,

        role: user.role,

        departmentId:
            user.departmentId?.toString() ?? null
    };
}


export async function createAuthService({

    userRepository,

    sessionRepository,

    passwordService,

    tokenService

}) {

    // Generate once during service initialization.

    const dummyPassword =
        randomBytes(24).toString("hex");

    const dummyHash =
        await passwordService.hashPassword(
            dummyPassword
        );


    async function login(input) {

        // STEP 01 — Validate credentials.

        const { email, password } =
            validateLogin(input);


        // STEP 02 — Find user.

        const user =
            await userRepository.findForLogin(email);


        // STEP 03 — Select real or dummy hash.

        const usableHash =
            hasUsablePasswordHash(user);

        const comparisonHash = usableHash

            ? user.passwordHash

            : dummyHash;


        // STEP 04 — Verify password.

        const passwordMatches =
            await passwordService.verifyPassword(

                password,

                comparisonHash
            );


        // STEP 05 — Validate account state.

        if (

            !user ||

            !usableHash ||

            !passwordMatches ||

            user.isActive !== true ||

            !ROLE_VALUES.includes(user.role)

        ) {

            throw invalidCredentials();
        }


        // STEP 06 — Allocate session identity.

        const sessionId =
            sessionRepository.allocateId();

        const userId = user._id.toString();

        const expiresAt = new Date(
            Date.now() + SESSION_TTL_MS
        );


        // STEP 07 — Generate credentials.

        const refresh =
            generateRefreshToken(sessionId);

        const accessToken =
            tokenService.signAccessToken({

                userId,

                sessionId,

                authVersion: user.authVersion
            });


        // STEP 08 — Prepare safe response.

        const response = {

            user: serializeUser(user),

            tokens: {

                accessToken,

                refreshToken: refresh.token,

                tokenType: "Bearer",

                expiresIn: ACCESS_TOKEN_TTL
            }
        };


        // STEP 09 — Persist authenticated session.

        await sessionRepository.create({

            sessionId,

            userId,

            authVersion: user.authVersion,

            currentTokenHash: refresh.tokenHash,

            expiresAt
        });


        // STEP 10 — Return credentials.

        return response;
    }


    async function authenticate(accessToken) {
        const { userId, sessionId, authVersion } =
            tokenService.verifyAccessToken(accessToken);
        const [user, session] = await Promise.all([
            userRepository.findForAuthentication(userId),
            sessionRepository.findForAuthentication(sessionId)
        ]);

        if (
            !session ||
            session.userId?.toString() !== userId ||
            session.revokedAt !== null ||
            !(session.expiresAt instanceof Date) ||
            !(session.expiresAt.getTime() > Date.now()) ||
            session.authVersion !== authVersion ||
            !user ||
            user.isActive !== true ||
            user.authVersion !== authVersion ||
            !ROLE_VALUES.includes(user.role)
        ) {
            throw invalidAccessToken();
        }

        const profile = serializeUser(user);
        const identity = Object.freeze({
            userId,
            sessionId,
            role: profile.role,
            departmentId: profile.departmentId,
            authVersion
        });

        return { identity, profile };
    }

    return Object.freeze({

        login,
        authenticate
    });
}
