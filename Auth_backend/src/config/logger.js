
import pino from "pino";
import { hostname } from "node:os";

const sensitiveFields = [
    "password",
    "passwordHash",
    "currentPassword",
    "newPassword",
    "accessToken",
    "refreshToken",
    "currentTokenHash",
    "token",
    "otp",
    "authorization",
    "cookie",
    "secret",
    "MONGODB_URI",
    "REDIS_URL",
    "JWT_ACCESS_SECRET",
    "PASSWORD_PEPPER",
    "ADMIN_PASSWORD",
    "tokenHash",
    "currentTokenHash",
    "usedTokenHashes",
    "*.tokenHash",
    "*.currentTokenHash",
    "*.usedTokenHashes",
];

const redactPaths = [
    ...sensitiveFields,

    ...sensitiveFields.map(
        (field) => `*.${field}`
    ),

    "req.headers",
    "req.body",
    "req.query",
    "req.url",
    "res.headers",
    "res.body",

    "err",
    "error",
    "config"
];

export function createLogger(
    config,
    destination
) {

    const options = {
        level: config.LOG_LEVEL,

        base: {
            service: "college-rbac-api",
            instanceId: `${hostname()}:${process.pid}`,
            environment: config.NODE_ENV,
            pid: process.pid
        },

        redact: {
            paths: redactPaths,
            censor: "[REDACTED]"
        }
    };

    return pino(options, destination);
}
