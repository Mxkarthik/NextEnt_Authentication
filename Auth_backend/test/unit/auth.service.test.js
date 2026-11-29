
import test from "node:test";
import assert from "node:assert/strict";

import { randomBytes } from "node:crypto";

import {
    createAuthService
} from "../../src/modules/auth/auth.service.js";

import {
    createPasswordService
} from "../../src/core/security/password.service.js";

import {
    createTokenService
} from "../../src/core/security/token.service.js";

import {
    parseRefreshToken
} from "../../src/core/security/refreshToken.service.js";

import {
    SESSION_TTL_MS
} from "../../src/core/security/session.constants.js";


const userId =
    "507f1f77bcf86cd799439011";

const sessionId =
    "507f1f77bcf86cd799439012";

const userHash =
    "$2b$12$" + "A".repeat(53);

const dummyHash =
    "$2b$12$" + "B".repeat(53);

const password = "SecurePassword123!";


const validUser = {

    _id: userId,

    fullName: "Test Administrator",

    email: "admin@example.com",

    role: "ADMIN",

    departmentId: null,

    passwordHash: userHash,

    isActive: true,

    authVersion: 0
};


const validInput = {

    email: "admin@example.com",

    password
};


async function setup({

    user = validUser,

    passwordMatches = true

} = {}) {

    const calls = {

        lookups: [],

        comparisons: [],

        sessions: [],

        signed: [],

        dummyHashes: 0
    };


    const userRepository = {

        async findForLogin(email) {

            calls.lookups.push(email);

            return user;
        }
    };


    const sessionRepository = {

        allocateId() {

            return sessionId;
        },

        async create(data) {

            calls.sessions.push(data);
        }
    };


    const passwordService = {

        async hashPassword() {

            calls.dummyHashes++;

            return dummyHash;
        },

        async verifyPassword(password, hash) {

            calls.comparisons.push({

                password,

                hash
            });

            return passwordMatches;
        }
    };


    const tokenService = {

        signAccessToken(claims) {

            calls.signed.push(claims);

            return "mock-access-token";
        }
    };


    const service = await createAuthService({

        userRepository,

        sessionRepository,

        passwordService,

        tokenService
    });


    return {

        service,

        calls,

        userRepository,

        sessionRepository,

        tokenService
    };
}


function isInvalidCredentials(error) {

    return (

        error.statusCode === 401 &&

        error.code === "INVALID_CREDENTIALS"
    );
}


// TEST 01 — Successful login for supported roles.

test("authenticates all supported active roles", async () => {

    for (const role of [

        "ADMIN",

        "FACULTY",

        "STUDENT"

    ]) {

        const { service, calls } = await setup({

            user: {

                ...validUser,

                role,

                departmentId: role === "ADMIN"

                    ? null

                    : "507f1f77bcf86cd799439013"
            }
        });

        const before = Date.now();

        const result = await service.login({

            ...validInput,

            email: " ADMIN@Example.COM "
        });

        assert.equal(result.user.role, role);

        assert.equal(result.user.id, userId);

        assert.equal(
            result.tokens.accessToken,
            "mock-access-token"
        );

        assert.equal(
            result.tokens.tokenType,
            "Bearer"
        );

        assert.equal(result.tokens.expiresIn, 900);

        assert.equal(
            result.user.passwordHash,
            undefined
        );

        assert.equal(
            result.user.authVersion,
            undefined
        );

        assert.deepEqual(calls.lookups, [
            "admin@example.com"
        ]);

        assert.equal(calls.sessions.length, 1);

        const stored = calls.sessions[0];

        assert.equal(stored.sessionId, sessionId);

        assert.equal(stored.userId, userId);

        assert.equal(stored.authVersion, 0);

        assert.ok(

            stored.expiresAt.getTime() >=
                before + SESSION_TTL_MS
        );

        assert.ok(

            stored.expiresAt.getTime() <=
                Date.now() + SESSION_TTL_MS
        );

        const parsed = parseRefreshToken(
            result.tokens.refreshToken
        );

        assert.equal(parsed.sessionId, sessionId);

        assert.equal(
            stored.currentTokenHash,
            parsed.tokenHash
        );

        assert.equal(
            JSON.stringify(stored).includes(
                result.tokens.refreshToken
            ),
            false
        );

        assert.deepEqual(calls.signed[0], {

            userId,

            sessionId,

            authVersion: 0
        });
    }
});


// TEST 02 — Nonexistent account.

test("uses dummy comparison for nonexistent users", async () => {

    const { service, calls } = await setup({

        user: null
    });

    await assert.rejects(

        () => service.login(validInput),

        isInvalidCredentials
    );

    assert.equal(calls.comparisons.length, 1);

    assert.equal(
        calls.comparisons[0].hash,
        dummyHash
    );

    assert.equal(calls.sessions.length, 0);

    assert.equal(calls.signed.length, 0);

    assert.equal(calls.dummyHashes, 1);
});


// TEST 03 — Incorrect password.

test("rejects incorrect passwords without creating sessions", async () => {

    const { service, calls } = await setup({

        passwordMatches: false
    });

    await assert.rejects(

        () => service.login(validInput),

        isInvalidCredentials
    );

    assert.equal(
        calls.comparisons[0].hash,
        userHash
    );

    assert.equal(calls.sessions.length, 0);

    assert.equal(calls.signed.length, 0);
});


// TEST 04 — Inactive account or unsupported role.

test("rejects inactive users and unsupported roles", async () => {

    for (const user of [

        { ...validUser, isActive: false },

        { ...validUser, role: "SUPER_ADMIN" }

    ]) {

        const { service, calls } =
            await setup({ user });

        await assert.rejects(

            () => service.login(validInput),

            isInvalidCredentials
        );

        assert.equal(calls.comparisons.length, 1);

        assert.equal(calls.sessions.length, 0);
    }
});


// TEST 05 — Malformed stored password hash.

test("rejects invalid stored hashes using dummy comparison", async () => {

    const { service, calls } = await setup({

        user: {

            ...validUser,

            passwordHash: "invalid-hash"
        }
    });

    await assert.rejects(

        () => service.login(validInput),

        isInvalidCredentials
    );

    assert.equal(
        calls.comparisons[0].hash,
        dummyHash
    );

    assert.equal(calls.sessions.length, 0);
});


// TEST 06 — Strict request validation.

test("rejects malformed and unexpected login inputs", async () => {

    const { service, calls } = await setup();

    for (const input of [

        null,

        {},

        { ...validInput, email: "invalid" },

        { ...validInput, password: "" },

        { ...validInput, password: 12345 },

        { ...validInput, password: "a".repeat(73) },

        { ...validInput, password: "🔒".repeat(19) },

        { ...validInput, password: "\uD800" },

        { ...validInput, password: "abc\0def" },

        { ...validInput, role: "ADMIN" },

        {
            ...validInput,
            email: { $ne: null }
        }

    ]) {

        await assert.rejects(

            () => service.login(input),

            error =>

                error.statusCode === 400 &&

                error.code === "INVALID_LOGIN_INPUT"
        );
    }

    assert.equal(calls.lookups.length, 0);

    assert.equal(calls.comparisons.length, 0);

    assert.equal(calls.sessions.length, 0);
});


// TEST 07 — Password preservation.

test("preserves exact password input and reuses dummy hash", async () => {

    const { service, calls } = await setup();

    const supplied = " SecurePassword123! ";

    await service.login({

        ...validInput,

        password: supplied
    });

    await service.login(validInput);

    assert.equal(
        calls.comparisons[0].password,
        supplied
    );

    assert.equal(calls.dummyHashes, 1);
});


// TEST 08 — User repository failure.

test("propagates unexpected user repository failures", async () => {

    const {

        service,

        userRepository,

        calls

    } = await setup();

    userRepository.findForLogin = async () => {

        throw new Error("Database unavailable");
    };

    await assert.rejects(

        () => service.login(validInput),

        /Database unavailable/
    );

    assert.equal(calls.sessions.length, 0);
});


// TEST 09 — Session persistence failure.

test("does not return credentials when session persistence fails", async () => {

    const { service, sessionRepository } =
        await setup();

    sessionRepository.create = async () => {

        throw new Error("Session persistence failed");
    };

    await assert.rejects(

        () => service.login(validInput),

        /Session persistence failed/
    );
});


// TEST 10 — Token generation failure.

test("does not persist a session when JWT signing fails", async () => {

    const {

        service,

        tokenService,

        calls

    } = await setup();

    tokenService.signAccessToken = () => {

        throw new Error("Signing failed");
    };

    await assert.rejects(

        () => service.login(validInput),

        /Signing failed/
    );

    assert.equal(calls.sessions.length, 0);
});


// TEST 11 — Real cryptographic components.

test("integrates real bcrypt, JWT and refresh token services", async () => {

    const passwordService =
        createPasswordService({

            BCRYPT_COST: 10
        });

    const tokenService =
        createTokenService({

            JWT_ACCESS_SECRET:
                randomBytes(32).toString("hex")
        });

    const hash =
        await passwordService.hashPassword(
            password
        );

    let storedSession;

    const service = await createAuthService({

        passwordService,

        tokenService,

        userRepository: {

            async findForLogin() {

                return {

                    ...validUser,

                    passwordHash: hash
                };
            }
        },

        sessionRepository: {

            allocateId() {

                return sessionId;
            },

            async create(data) {

                storedSession = data;
            }
        }
    });

    const result =
        await service.login(validInput);

    const claims =
        tokenService.verifyAccessToken(
            result.tokens.accessToken
        );

    assert.equal(claims.userId, userId);

    assert.equal(claims.sessionId, sessionId);

    assert.equal(
        claims.authVersion,
        storedSession.authVersion
    );

    const refresh = parseRefreshToken(
        result.tokens.refreshToken
    );

    assert.equal(
        refresh.tokenHash,
        storedSession.currentTokenHash
    );

    await assert.rejects(

        () => service.login({

            ...validInput,

            password: "IncorrectPassword123!"
        }),

        isInvalidCredentials
    );
});
