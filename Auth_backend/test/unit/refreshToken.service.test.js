
import test from "node:test";
import assert from "node:assert/strict";

import {
    createHash
} from "node:crypto";

import {
    generateRefreshToken,
    parseRefreshToken
} from "../../src/core/security/refreshToken.service.js";


const sessionId =
    "507f1f77bcf86cd799439011";


function assertInvalid(token) {

    assert.throws(

        () => parseRefreshToken(token),

        error =>

            error.statusCode === 401 &&

            error.code === "INVALID_REFRESH_TOKEN"
    );
}


// TEST 01

test("generates correctly structured refresh tokens", () => {

    const result = generateRefreshToken(sessionId);

    assert.equal(result.token.length, 68);

    const [id, secret] = result.token.split(".");

    assert.equal(id, sessionId);

    assert.equal(secret.length, 43);

    assert.equal(

        Buffer.from(secret, "base64url").length,

        32
    );

    assert.equal(Object.isFrozen(result), true);
});


// TEST 02

test("generates unique refresh tokens", () => {

    const generated = Array.from(

        { length: 20 },

        () => generateRefreshToken(sessionId)
    );

    assert.equal(

        new Set(
            generated.map(item => item.token)
        ).size,

        20
    );

    assert.equal(

        new Set(
            generated.map(item => item.tokenHash)
        ).size,

        20
    );
});


// TEST 03

test("generates SHA-256 token hashes", () => {

    const { token, tokenHash } =
        generateRefreshToken(sessionId);

    const expected = createHash("sha256")

        .update(token, "utf8")

        .digest("hex");

    assert.equal(tokenHash, expected);

    assert.match(tokenHash, /^[a-f0-9]{64}$/);

    assert.notEqual(token, tokenHash);
});


// TEST 04

test("parses valid tokens consistently", () => {

    const generated =
        generateRefreshToken(sessionId);

    const parsed =
        parseRefreshToken(generated.token);

    assert.equal(parsed.sessionId, sessionId);

    assert.equal(

        parsed.tokenHash,

        generated.tokenHash
    );

    assert.equal(parsed.token, undefined);

    assert.equal(Object.isFrozen(parsed), true);
});


// TEST 05

test("rejects invalid session identifiers", () => {

    for (const id of [

        null,

        undefined,

        12345,

        "",

        "invalid-id",

        "z".repeat(24),

        "a".repeat(25)

    ]) {

        assert.throws(

            () => generateRefreshToken(id),

            /Invalid refresh token session identifier/
        );
    }
});


// TEST 06

test("rejects malformed refresh token inputs", () => {

    const { token } =
        generateRefreshToken(sessionId);

    for (const input of [

        null,

        undefined,

        12345,

        {},

        "",

        "invalid-token",

        token + ".extra",

        token + "\n",

        "a".repeat(2048)

    ]) {

        assertInvalid(input);
    }
});


// TEST 07

test("rejects invalid refresh token secret encoding", () => {

    const invalidSecret =
        "a".repeat(42) + "!";

    assertInvalid(
        `${sessionId}.${invalidSecret}`
    );

    assertInvalid(
        `${sessionId}.${"a".repeat(42)}=`
    );
});


// TEST 08

test("rejects non-canonical base64url secrets", () => {

    const canonical = Buffer.alloc(32)
        .toString("base64url");

    // Same decoded bytes, invalid canonical encoding.

    const nonCanonical =

        canonical.slice(0, -1) + "B";

    assert.deepEqual(

        Buffer.from(canonical, "base64url"),

        Buffer.from(nonCanonical, "base64url")
    );

    assertInvalid(
        `${sessionId}.${nonCanonical}`
    );
});


// TEST 09

test("modified token produces a different hash", () => {

    const original =
        generateRefreshToken(sessionId);

    const secret = original.token.split(".")[1];

    const replacement =
        secret[0] === "A" ? "B" : "A";

    const modifiedToken =

        `${sessionId}.${replacement}${secret.slice(1)}`;

    const parsed =
        parseRefreshToken(modifiedToken);

    assert.notEqual(

        parsed.tokenHash,

        original.tokenHash
    );
});


// TEST 10

test("binds the token hash to its session identifier", () => {

    const generated =
        generateRefreshToken(sessionId);

    const secret =
        generated.token.split(".")[1];

    const otherSessionId =
        "507f1f77bcf86cd799439012";

    const modified =
        `${otherSessionId}.${secret}`;

    const parsed =
        parseRefreshToken(modified);

    assert.equal(

        parsed.sessionId,

        otherSessionId
    );

    assert.notEqual(

        parsed.tokenHash,

        generated.tokenHash
    );
});
