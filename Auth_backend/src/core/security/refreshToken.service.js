
import {
    randomBytes,
    createHash
} from "node:crypto";

import {
    AppError
} from "../errors/AppError.js";


const SESSION_ID_PATTERN =
    /^[a-f0-9]{24}$/;

const SECRET_PATTERN =
    /^[A-Za-z0-9_-]{43}$/;

const SECRET_BYTES = 32;

const TOKEN_LENGTH = 68;


function isValidSessionId(sessionId) {

    return (

        typeof sessionId === "string" &&

        sessionId.length === 24 &&

        SESSION_ID_PATTERN.test(sessionId)
    );
}


function invalidRefreshToken() {

    return new AppError(

        401,

        "INVALID_REFRESH_TOKEN",

        "Invalid or expired refresh token"
    );
}


function hashToken(token) {

    return createHash("sha256")

        .update(token, "utf8")

        .digest("hex");
}


export function generateRefreshToken(sessionId) {

    if (!isValidSessionId(sessionId)) {

        throw new Error(
            "Invalid refresh token session identifier"
        );
    }

    const secret = randomBytes(
        SECRET_BYTES
    ).toString("base64url");

    const token = `${sessionId}.${secret}`;

    return Object.freeze({

        token,

        tokenHash: hashToken(token)
    });
}


export function parseRefreshToken(token) {

    if (

        typeof token !== "string" ||

        token.length !== TOKEN_LENGTH

    ) {

        throw invalidRefreshToken();
    }

    const parts = token.split(".");

    if (parts.length !== 2) {

        throw invalidRefreshToken();
    }

    const [sessionId, secret] = parts;

    if (

        !isValidSessionId(sessionId) ||

        secret.length !== 43 ||

        !SECRET_PATTERN.test(secret)

    ) {

        throw invalidRefreshToken();
    }

    const decodedSecret = Buffer.from(

        secret,

        "base64url"
    );

    // Reject non-canonical encodings.

    if (

        decodedSecret.length !== SECRET_BYTES ||

        decodedSecret.toString("base64url") !== secret

    ) {

        throw invalidRefreshToken();
    }

    return Object.freeze({

        sessionId,

        tokenHash: hashToken(token)
    });
}
