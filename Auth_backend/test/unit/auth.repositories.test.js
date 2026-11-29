
import test from "node:test";
import assert from "node:assert/strict";

import {
    createUserRepository
} from "../../src/modules/auth/user.repository.js";

import {
    createSessionRepository
} from "../../src/modules/auth/session.repository.js";


// TEST 01

test("retrieves authentication-specific user fields", async () => {

    let filter;
    let projection;
    let leanCalled = false;

    const expected = {
        email: "admin@example.com"
    };

    const query = {

        select(value) {
            projection = value;
            return this;
        },

        lean() {
            leanCalled = true;
            return this;
        },

        async exec() {
            return expected;
        }
    };

    const User = {

        findOne(value) {
            filter = value;
            return query;
        }
    };

    const repository =
        createUserRepository(User);

    const result =
        await repository.findForLogin(
            "admin@example.com"
        );

    assert.deepEqual(filter, {
        email: "admin@example.com"
    });

    assert.ok(
        projection.includes("+passwordHash")
    );

    assert.ok(
        projection.includes("authVersion")
    );

    assert.equal(leanCalled, true);

    assert.equal(result, expected);
});


// TEST 02

test("allocates unique MongoDB session identifiers", () => {

    const repository =
        createSessionRepository({});

    const first = repository.allocateId();

    const second = repository.allocateId();

    assert.match(first, /^[a-f0-9]{24}$/);

    assert.match(second, /^[a-f0-9]{24}$/);

    assert.notEqual(first, second);
});


// TEST 03

test("persists only allowed session fields", async () => {

    let stored;

    const Session = {

        async create(data) {
            stored = data;
        }
    };

    const repository =
        createSessionRepository(Session);

    const input = {

        sessionId: "507f1f77bcf86cd799439011",

        userId: "507f1f77bcf86cd799439012",

        authVersion: 0,

        currentTokenHash: "a".repeat(64),

        expiresAt: new Date(),

        refreshToken: "must-not-be-persisted"
    };

    await repository.create(input);

    assert.equal(stored._id, input.sessionId);

    assert.equal(stored.userId, input.userId);

    assert.equal(stored.authVersion, 0);

    assert.equal(
        stored.currentTokenHash,
        input.currentTokenHash
    );

    assert.deepEqual(stored.usedTokenHashes, []);

    assert.equal(stored.revokedAt, null);

    assert.equal(stored.revokedReason, null);

    assert.equal(
        stored.expiresAt,
        input.expiresAt
    );

    assert.equal(
        Object.hasOwn(stored, "refreshToken"),
        false
    );
});
