
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";

import { AppError } from "../errors/AppError.js";


const ISSUER = "nextent-college-api";

const AUDIENCE = "nextent-college-client";

const ALGORITHM = "HS256";

export const ACCESS_TOKEN_TTL = 15 * 60;

const OBJECT_ID_PATTERN = /^[a-f0-9]{24}$/;

const UUID_PATTERN =
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;


function isObjectId(value) {

    return (
        typeof value === "string" &&
        value.length === 24 &&
        OBJECT_ID_PATTERN.test(value)
    );
}


function isValidVersion(value) {

    return (
        Number.isSafeInteger(value) &&
        value >= 0
    );
}


export function invalidAccessToken() {

    return new AppError(
        401,
        "INVALID_ACCESS_TOKEN",
        "Invalid or expired access token"
    );
}


export function createTokenService(config) {

    if (
        typeof config.JWT_ACCESS_SECRET !== "string" ||
        config.JWT_ACCESS_SECRET.length !== 64 ||
        !/^[a-fA-F0-9]{64}$/.test(
            config.JWT_ACCESS_SECRET
        )
    ) {

        throw new Error(
            "Invalid JWT signing configuration"
        );
    }

    const secret = Buffer.from(
        config.JWT_ACCESS_SECRET,
        "hex"
    );


    // Generate an access token.

    function signAccessToken({

        userId,
        sessionId,
        authVersion

    }) {

        if (
            !isObjectId(userId) ||
            !isObjectId(sessionId) ||
            !isValidVersion(authVersion)
        ) {

            throw new Error(
                "Invalid access token claims"
            );
        }

        return jwt.sign({

            sid: sessionId,

            ver: authVersion,

            token_use: "access"

        }, secret, {

            algorithm: ALGORITHM,

            issuer: ISSUER,

            audience: AUDIENCE,

            subject: userId,

            jwtid: randomUUID(),

            expiresIn: ACCESS_TOKEN_TTL
        });
    }


    // Verify an incoming access token.

    function verifyAccessToken(token) {

        if (
            typeof token !== "string" ||
            token.length === 0 ||
            token.length > 2048
        ) {

            throw invalidAccessToken();
        }

        const now = Math.floor(Date.now() / 1000);

        let decoded;

        try {

            decoded = jwt.verify(
                token,
                secret,
                {
                    algorithms: [ALGORITHM],

                    issuer: ISSUER,

                    audience: AUDIENCE,

                    maxAge: ACCESS_TOKEN_TTL,

                    clockTolerance: 0,

                    clockTimestamp: now,

                    complete: true
                }
            );

        } catch {

            throw invalidAccessToken();
        }

        const { header, payload } = decoded;

        if (

            header.typ !== "JWT" ||

            !payload ||

            typeof payload !== "object" ||

            payload.iss !== ISSUER ||

            payload.aud !== AUDIENCE ||

            !isObjectId(payload.sub) ||

            !isObjectId(payload.sid) ||

            !isValidVersion(payload.ver) ||

            payload.token_use !== "access" ||

            typeof payload.jti !== "string" ||

            payload.jti.length !== 36 ||

            !UUID_PATTERN.test(payload.jti) ||

            !Number.isSafeInteger(payload.iat) ||

            !Number.isSafeInteger(payload.exp) ||

            payload.iat <= 0 ||

            payload.iat > now ||

            payload.exp <= now ||

            payload.exp <= payload.iat ||

            payload.exp - payload.iat >
                ACCESS_TOKEN_TTL

        ) {

            throw invalidAccessToken();
        }

        return Object.freeze({

            userId: payload.sub,

            sessionId: payload.sid,

            authVersion: payload.ver,

            tokenId: payload.jti,

            issuedAt: payload.iat,

            expiresAt: payload.exp
        });
    }


    return Object.freeze({

        signAccessToken,

        verifyAccessToken
    });
}
