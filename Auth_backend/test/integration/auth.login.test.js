
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import { createApp } from "../../src/app.js";

import {
    createLogger
} from "../../src/config/logger.js";

import {
    AppError
} from "../../src/core/errors/AppError.js";


const PATH = "/api/v1/auth/login";


const credentials = {

    email: "admin@example.com",

    password: "TestPassword12345!"
};


function setup({

    login,

    checkIp,

    checkAccount,

    isReady

} = {}) {

    const calls = [];

    const config = {

        NODE_ENV: "test",

        LOG_LEVEL: "silent"
    };

    const logger = createLogger(config);

    const database = {

        isReady: async () => true
    };

    const allowed = {

        allowed: true,

        retryAfter: 60
    };

    const authRuntime = {
        authenticate: () => {
            assert.fail("Login must not require access-token authentication");
        },

        authService: {

            login: async input => {

                calls.push(["login", input]);

                if (login) {
                    return login(input);
                }

                return {

                    user: {

                        id: "507f1f77bcf86cd799439011",

                        fullName: "Test Administrator",

                        email: input.email,

                        role: "ADMIN",

                        departmentId: null
                    },

                    tokens: {

                        accessToken: "mock-access-token",

                        refreshToken: "mock-refresh-token",

                        tokenType: "Bearer",

                        expiresIn: 900
                    }
                };
            }
        },

        rateLimitService: {

            checkIp: async ip => {

                calls.push(["ip", ip]);

                return checkIp
                    ? checkIp(ip)
                    : allowed;
            },

            checkAccount: async email => {

                calls.push(["account", email]);

                return checkAccount
                    ? checkAccount(email)
                    : allowed;
            }
        },

        isReady: isReady || (async () => true)
    };


    return {

        calls,

        app: createApp({

            config,

            logger,

            database,

            authRuntime
        })
    };
}


test("returns successful login response", async () => {

    const { app, calls } = setup();

    const response = await request(app)

        .post(PATH)

        .send({

            ...credentials,

            email: " ADMIN@Example.COM "
        })

        .expect(200);


    assert.equal(response.body.success, true);

    assert.equal(
        response.body.data.user.role,
        "ADMIN"
    );

    assert.equal(
        response.body.data.user.email,
        "admin@example.com"
    );

    assert.equal(
        response.body.data.tokens.tokenType,
        "Bearer"
    );

    assert.equal(
        response.body.data.tokens.expiresIn,
        900
    );

    assert.equal(
        response.headers["cache-control"],
        "no-store"
    );

    assert.equal(
        response.body.requestId,
        response.headers["x-request-id"]
    );

    assert.deepEqual(

        calls.map(call => call[0]),

        ["ip", "account", "login"]
    );

    assert.equal(
        calls[2][1].password,
        credentials.password
    );
});


test("rejects invalid login input before account quota", async () => {

    const { app, calls } = setup();

    const response = await request(app)

        .post(PATH)

        .send({

            ...credentials,

            role: "ADMIN"
        })

        .expect(400);


    assert.equal(
        response.body.error.code,
        "INVALID_LOGIN_INPUT"
    );

    assert.deepEqual(
        calls.map(call => call[0]),
        ["ip"]
    );
});


test("returns generic invalid credentials response", async () => {

    const { app } = setup({

        login: async () => {

            throw new AppError(

                401,

                "INVALID_CREDENTIALS",

                "Invalid email or password"
            );
        }
    });

    const response = await request(app)

        .post(PATH)

        .send(credentials)

        .expect(401);


    assert.equal(
        response.body.error.code,
        "INVALID_CREDENTIALS"
    );

    assert.equal(response.body.data, undefined);
});


test("blocks exceeded IP quota before authentication", async () => {

    const { app, calls } = setup({

        checkIp: async () => ({

            allowed: false,

            retryAfter: 42
        })
    });

    const response = await request(app)

        .post(PATH)

        .send(credentials)

        .expect(429);


    assert.equal(
        response.headers["retry-after"],
        "42"
    );

    assert.equal(
        response.body.error.code,
        "RATE_LIMIT_EXCEEDED"
    );

    assert.deepEqual(
        calls.map(call => call[0]),
        ["ip"]
    );
});


test("blocks exceeded account quota before authentication", async () => {

    const { app, calls } = setup({

        checkAccount: async () => ({

            allowed: false,

            retryAfter: 800
        })
    });

    const response = await request(app)

        .post(PATH)

        .send(credentials)

        .expect(429);


    assert.equal(
        response.headers["retry-after"],
        "800"
    );

    assert.equal(
        response.body.error.code,
        "RATE_LIMIT_EXCEEDED"
    );

    assert.deepEqual(
        calls.map(call => call[0]),
        ["ip", "account"]
    );
});


test("fails closed when security infrastructure is unavailable", async () => {

    const { app, calls } = setup({

        checkIp: async () => {

            throw new AppError(

                503,

                "SECURITY_SERVICE_UNAVAILABLE",

                "Authentication temporarily unavailable"
            );
        }
    });

    const response = await request(app)

        .post(PATH)

        .send(credentials)

        .expect(503);


    assert.equal(
        response.body.error.code,
        "SECURITY_SERVICE_UNAVAILABLE"
    );

    assert.deepEqual(
        calls.map(call => call[0]),
        ["ip"]
    );
});


test("sanitizes unexpected authentication failures", async () => {

    const { app } = setup({

        login: async () => {

            throw new Error(
                "Sensitive internal database details"
            );
        }
    });

    const response = await request(app)

        .post(PATH)

        .send(credentials)

        .expect(500);


    assert.equal(
        response.body.error.code,
        "INTERNAL_SERVER_ERROR"
    );

    assert.equal(

        JSON.stringify(response.body)

            .includes("Sensitive internal"),

        false
    );
});


test("does not trust spoofed forwarded IP addresses", async () => {

    const { app, calls } = setup();

    await request(app)

        .post(PATH)

        .set("X-Forwarded-For", "203.0.113.99")

        .send(credentials)

        .expect(200);


    assert.equal(
        typeof calls[0][1],
        "string"
    );

    assert.notEqual(
        calls[0][1],
        "203.0.113.99"
    );
});


test("returns unhealthy readiness when Redis is unavailable", async () => {

    const { app } = setup({

        isReady: async () => false
    });

    const response = await request(app)

        .get("/health/ready")

        .expect(503);


    assert.equal(

        response.body.error.code,

        "SERVICE_NOT_READY"
    );
});
