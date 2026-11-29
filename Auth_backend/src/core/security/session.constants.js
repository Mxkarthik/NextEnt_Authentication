export const SESSION_TTL_MS =
    7 * 24 * 60 * 60 * 1000;

export const MAX_REFRESH_ROTATIONS = 1024;

export const TOKEN_HASH_PATTERN =
    /^[a-f0-9]{64}$/;

export const SESSION_REVOCATION_REASONS =
    Object.freeze({

        LOGOUT: "LOGOUT",

        LOGOUT_ALL: "LOGOUT_ALL",

        TOKEN_REUSE: "TOKEN_REUSE",

        PASSWORD_CHANGED: "PASSWORD_CHANGED",

        ACCOUNT_DISABLED: "ACCOUNT_DISABLED",

        ROLE_CHANGED: "ROLE_CHANGED",

        ROTATION_LIMIT: "ROTATION_LIMIT"

    });