
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
    createSessionModel
} from "../../src/models/session.model.js";

import {
    SESSION_TTL_MS,
    MAX_REFRESH_ROTATIONS,
    SESSION_REVOCATION_REASONS
} from "../../src/core/security/session.constants.js";


const connection = mongoose.createConnection();

const Session = createSessionModel(connection);


const validSession = {

    userId: new mongoose.Types.ObjectId(),

    authVersion: 0,

    currentTokenHash: "a".repeat(64)
};


// TEST 01

test("creates a valid session with secure defaults", async () => {

    const before = Date.now();

    const session = new Session(validSession);

    await session.validate();

    const after = Date.now();

    assert.equal(session.revokedAt, null);

    assert.equal(session.revokedReason, null);

    assert.equal(session.usedTokenHashes.length, 0);

    assert.ok(
        session.expiresAt.getTime() >=
        before + SESSION_TTL_MS
    );

    assert.ok(
        session.expiresAt.getTime() <=
        after + SESSION_TTL_MS
    );
});


// TEST 02

test("rejects missing required session fields", async () => {

    const session = new Session({});

    await assert.rejects(

        () => session.validate(),

        error => {

            assert.ok(error.errors.userId);

            assert.ok(error.errors.authVersion);

            assert.ok(error.errors.currentTokenHash);

            return true;
        }
    );
});


// TEST 03

test("rejects invalid user identifiers", async () => {

    const session = new Session({

        ...validSession,

        userId: "invalid-id"
    });

    await assert.rejects(

        () => session.validate(),

        /userId/
    );
});


// TEST 04

test("rejects invalid authentication versions", async () => {

    for (const authVersion of [-1, 1.5]) {

        const session = new Session({

            ...validSession,

            authVersion
        });

        await assert.rejects(

            () => session.validate(),

            /authVersion/
        );
    }
});


// TEST 05

test("rejects invalid current token hashes", async () => {

    for (const hash of [

        "plaintext-token",

        "z".repeat(64),

        "a".repeat(63),

        "a".repeat(65)

    ]) {

        const session = new Session({

            ...validSession,

            currentTokenHash: hash
        });

        await assert.rejects(

            () => session.validate(),

            /currentTokenHash/
        );
    }
});


// TEST 06

test("rejects malformed and duplicate token history", async () => {

    const previousHash = "b".repeat(64);

    for (const usedTokenHashes of [

        ["invalid-hash"],

        [previousHash, previousHash]

    ]) {

        const session = new Session({

            ...validSession,

            usedTokenHashes
        });

        await assert.rejects(

            () => session.validate(),

            /usedTokenHashes/
        );
    }
});


// TEST 07

test("rejects current token appearing in used history", async () => {

    const session = new Session({

        ...validSession,

        usedTokenHashes: [
            validSession.currentTokenHash
        ]
    });

    await assert.rejects(

        () => session.validate(),

        /usedTokenHashes/
    );
});


// TEST 08

test("enforces bounded refresh token history", async () => {

    const usedTokenHashes = Array.from(

        { length: MAX_REFRESH_ROTATIONS + 1 },

        (_, index) => index
            .toString(16)
            .padStart(64, "0")
    );

    const session = new Session({

        ...validSession,

        usedTokenHashes
    });

    await assert.rejects(

        () => session.validate(),

        /usedTokenHashes/
    );
});


// TEST 09

test("rejects inconsistent revocation information", async () => {

    for (const revocation of [

        { revokedAt: new Date() },

        {
            revokedReason:
                SESSION_REVOCATION_REASONS.LOGOUT
        },

        {
            revokedAt: new Date(),

            revokedReason: "INVALID_REASON"
        }

    ]) {

        const session = new Session({

            ...validSession,

            ...revocation
        });

        await assert.rejects(

            () => session.validate(),

            /revokedReason/
        );
    }
});


// TEST 10

test("accepts valid revoked sessions", async () => {

    const session = new Session({

        ...validSession,

        revokedAt: new Date(),

        revokedReason:
            SESSION_REVOCATION_REASONS.TOKEN_REUSE
    });

    await session.validate();

    assert.equal(
        session.revokedReason,
        "TOKEN_REUSE"
    );
});


// TEST 11

test("protects sensitive session fields", () => {

    const session = new Session({

        ...validSession,

        usedTokenHashes: [
            "b".repeat(64)
        ]
    });

    const json = session.toJSON();

    assert.equal(json.currentTokenHash, undefined);

    assert.equal(json.usedTokenHashes, undefined);

    assert.equal(json.authVersion, undefined);

    assert.equal(json.__v, undefined);

    for (const field of [

        "currentTokenHash",

        "usedTokenHashes"

    ]) {

        assert.equal(

            Session.schema.path(field)
                .options.select,

            false
        );
    }

    assert.ok(json.userId);
});


// TEST 12

test("declares session indexes and reuses the model", () => {

    const indexes = Session.schema.indexes();

    const ttl = indexes.find(

        ([fields, options]) =>

            fields.expiresAt === 1 &&

            options.expireAfterSeconds === 0
    );

    assert.ok(ttl);

    const userIndex = indexes.find(

        ([fields]) =>

            fields.userId === 1 &&

            fields.revokedAt === 1 &&

            fields.expiresAt === 1
    );

    assert.ok(userIndex);

    assert.equal(

        createSessionModel(connection),

        Session
    );
});
