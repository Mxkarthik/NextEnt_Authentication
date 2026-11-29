import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { createLogger } from "../../src/config/logger.js";
import { ROLES, ROLE_VALUES } from "../../src/core/security/roles.js";
import { createTokenService } from "../../src/core/security/token.service.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { createAuthService } from "../../src/modules/auth/auth.service.js";

const PATH = "/api/v1/auth/me";
const userId = "507f1f77bcf86cd799439011";
const sessionId = "507f1f77bcf86cd799439012";
const departmentId = "507f1f77bcf86cd799439013";
const secret = "ab".repeat(32);
const claims = { userId, sessionId, authVersion: 2 };
const tokenService = createTokenService({ JWT_ACCESS_SECRET: secret });

function signedToken({ key = secret, issuedAt = Math.floor(Date.now() / 1000), role } = {}) {
    return jwt.sign({
        sid: sessionId,
        ver: claims.authVersion,
        token_use: "access",
        iat: issuedAt,
        role
    }, Buffer.from(key, "hex"), {
        algorithm: "HS256",
        issuer: "nextent-college-api",
        audience: "nextent-college-client",
        subject: userId,
        jwtid: randomUUID(),
        expiresIn: 900
    });
}

async function setup(t, { user = {}, session = {}, failure } = {}) {
    const findUser = t.mock.fn(async () => {
        if (failure) {
            throw failure;
        }
        return user === null ? null : {
            _id: new mongoose.Types.ObjectId(userId),
            fullName: "Test User",
            email: "test@example.com",
            role: ROLES.ADMIN,
            departmentId: null,
            isActive: true,
            authVersion: claims.authVersion,
            passwordHash: "excluded-password-hash",
            createdAt: new Date(),
            __v: 1,
            ...user
        };
    });
    const findSession = t.mock.fn(async () => session === null ? null : {
        userId: new mongoose.Types.ObjectId(userId),
        authVersion: claims.authVersion,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        ...session
    });
    const authService = await createAuthService({
        tokenService,
        userRepository: { findForAuthentication: findUser },
        sessionRepository: { findForAuthentication: findSession },
        passwordService: { hashPassword: async () => "unused-dummy-hash" }
    });
    const config = { NODE_ENV: "test", LOG_LEVEL: "silent" };
    const app = createApp({
        config,
        logger: createLogger(config),
        database: { isReady: async () => true },
        authRuntime: {
            authService,
            authenticate: createAuthenticate(authService),
            rateLimitService: {},
            isReady: async () => true
        }
    });

    return { app, findUser, findSession };
}

const invalidHeaders = [
    ["missing Authorization", () => undefined],
    ["invalid Bearer format", () => "Basic abc.def.ghi"],
    ["invalid JWT signature", () => `Bearer ${signedToken({ key: "cd".repeat(32) })}`],
    ["expired access token", () => `Bearer ${signedToken({
        issuedAt: Math.floor(Date.now() / 1000) - 901
    })}`]
];

for (const [label, makeHeader] of invalidHeaders) {
    test(`GET /auth/me rejects ${label} before database lookup`, async t => {
        const { app, findUser, findSession } = await setup(t);
        const call = request(app).get(PATH);
        const header = makeHeader();
        if (header) {
            call.set("Authorization", header);
        }
        const response = await call.expect(401);
        assert.equal(response.body.error.code, "INVALID_ACCESS_TOKEN");
        assert.equal(response.headers["www-authenticate"], "Bearer");
        assert.equal(response.headers["cache-control"], "no-store");
        assert.equal(findUser.mock.callCount(), 0);
        assert.equal(findSession.mock.callCount(), 0);
    });
}

test("GET /auth/me ignores access tokens outside the Authorization header", async t => {
    const { app, findUser, findSession } = await setup(t);
    const accessToken = tokenService.signAccessToken(claims);
    await request(app)
        .get(PATH)
        .query({ access_token: accessToken })
        .set("Cookie", `access_token=${accessToken}`)
        .send({ accessToken })
        .expect(401);
    assert.equal(findUser.mock.callCount(), 0);
    assert.equal(findSession.mock.callCount(), 0);
});

const invalidState = [
    ["missing user", { user: null }],
    ["disabled user", { user: { isActive: false } }],
    ["missing session", { session: null }],
    ["revoked session", { session: { revokedAt: new Date() } }],
    ["expired session", { session: { expiresAt: new Date(0) } }],
    ["session owned by another user", { session: { userId: departmentId } }],
    ["user version mismatch", { user: { authVersion: 3 } }],
    ["session version mismatch", { session: { authVersion: 3 } }],
    ["unsupported database role", { user: { role: "SUPERADMIN" } }]
];

for (const [label, state] of invalidState) {
    test(`GET /auth/me rejects ${label}`, async t => {
        const { app } = await setup(t, state);
        const response = await request(app)
            .get(PATH)
            .auth(tokenService.signAccessToken(claims), { type: "bearer" })
            .expect(401);
        assert.equal(response.body.error.code, "INVALID_ACCESS_TOKEN");
        assert.equal(response.body.data, undefined);
    });
}

for (const role of ROLE_VALUES) {
    test(`GET /auth/me returns the safe profile for ${role}`, async t => {
        const assignedDepartment = role === ROLES.ADMIN ? null : departmentId;
        const { app, findUser, findSession } = await setup(t, {
            user: {
                role,
                departmentId: assignedDepartment && new mongoose.Types.ObjectId(assignedDepartment)
            }
        });
        const response = await request(app)
            .get(PATH)
            .query({ userId: departmentId })
            .set("X-Role", "SUPERADMIN")
            .send({ role: "SUPERADMIN" })
            .auth(signedToken({ role: "SUPERADMIN" }), { type: "bearer" })
            .expect(200);

        assert.equal(response.headers["cache-control"], "no-store");
        assert.match(response.headers["x-request-id"], /^[a-f0-9-]{36}$/);
        assert.deepEqual(response.body, {
            success: true,
            data: {
                user: {
                    id: userId,
                    fullName: "Test User",
                    email: "test@example.com",
                    role,
                    departmentId: assignedDepartment
                }
            },
            requestId: response.headers["x-request-id"]
        });
        assert.deepEqual(findUser.mock.calls.map(call => call.arguments), [[userId]]);
        assert.deepEqual(findSession.mock.calls.map(call => call.arguments), [[sessionId]]);
    });
}

test("GET /auth/me sanitizes unexpected repository failures", async t => {
    const { app } = await setup(t, { failure: new Error("private database details") });
    const response = await request(app)
        .get(PATH)
        .auth(tokenService.signAccessToken(claims), { type: "bearer" })
        .expect(500);
    assert.deepEqual(response.body, {
        success: false,
        error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "An unexpected error occurred"
        },
        requestId: response.headers["x-request-id"]
    });
});
