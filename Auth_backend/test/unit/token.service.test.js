
import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

import {
    randomBytes,
    randomUUID
} from "node:crypto";

import {
    createTokenService
} from "../../src/core/security/token.service.js";


const config = {

    JWT_ACCESS_SECRET:
        randomBytes(32).toString("hex")
};

const service = createTokenService(config);

const secret = Buffer.from(
    config.JWT_ACCESS_SECRET,
    "hex"
);

const identity = {

    userId: "507f1f77bcf86cd799439011",

    sessionId: "507f1f77bcf86cd799439012",

    authVersion: 0
};


function assertInvalid(token) {

    assert.throws(

        () => service.verifyAccessToken(token),

        (error) =>
            error.statusCode === 401 &&
            error.code === "INVALID_ACCESS_TOKEN"
    );
}


function customToken(overrides = {}, options = {}) {

    return jwt.sign({

        sid: identity.sessionId,

        ver: identity.authVersion,

        token_use: "access",

        ...overrides

    }, secret, {

        algorithm: "HS256",

        issuer: "nextent-college-api",

        audience: "nextent-college-client",

        subject: identity.userId,

        jwtid: randomUUID(),

        expiresIn: 900,

        ...options
    });
}


// TEST 01 — Valid token lifecycle

test("signs and verifies valid access tokens", () => {

    const token =
        service.signAccessToken(identity);

    const claims =
        service.verifyAccessToken(token);

    assert.equal(
        claims.userId,
        identity.userId
    );

    assert.equal(
        claims.sessionId,
        identity.sessionId
    );

    assert.equal(claims.authVersion, 0);

    assert.ok(claims.tokenId);

    assert.equal(
        Object.isFrozen(claims),
        true
    );
});


// TEST 02 — Algorithm and expiration

test("uses HS256 and a 15-minute expiration", () => {

    const token =
        service.signAccessToken(identity);

    const decoded = jwt.decode(
        token,
        { complete: true }
    );

    assert.equal(decoded.header.alg, "HS256");

    assert.equal(decoded.header.typ, "JWT");

    assert.equal(
        decoded.payload.exp -
        decoded.payload.iat,
        900
    );

    assert.equal(
        decoded.payload.token_use,
        "access"
    );

    assert.equal(
        decoded.payload.role,
        undefined
    );
});


// TEST 03 — Unique JWT identifier

test("generates unique token identifiers", () => {

    const first = service.verifyAccessToken(
        service.signAccessToken(identity)
    );

    const second = service.verifyAccessToken(
        service.signAccessToken(identity)
    );

    assert.notEqual(
        first.tokenId,
        second.tokenId
    );
});


// TEST 04 — Incorrect signing key

test("rejects tokens signed with another secret", () => {

    const otherService = createTokenService({

        JWT_ACCESS_SECRET:
            randomBytes(32).toString("hex")
    });

    assertInvalid(
        otherService.signAccessToken(identity)
    );
});


// TEST 05 — Expired tokens

test("rejects expired access tokens", () => {

    assertInvalid(
        customToken(
            {},
            { expiresIn: -1 }
        )
    );
});


// TEST 06 — Payload tampering

test("rejects tampered token payloads", () => {

    const token =
        service.signAccessToken(identity);

    const parts = token.split(".");

    const payload = JSON.parse(
        Buffer.from(
            parts[1],
            "base64url"
        ).toString("utf8")
    );

    payload.ver = 999;

    parts[1] = Buffer.from(
        JSON.stringify(payload)
    ).toString("base64url");

    assertInvalid(parts.join("."));
});


// TEST 07 — Algorithm and header protection

test("rejects unsupported algorithms and token types", () => {

    assertInvalid(
        customToken(
            {},
            { algorithm: "HS384" }
        )
    );

    const unsignedToken = jwt.sign(
        { token_use: "access" },
        null,
        { algorithm: "none" }
    );

    assertInvalid(unsignedToken);

    assertInvalid(
        customToken(
            {},
            { header: { typ: "OTHER" } }
        )
    );
});


// TEST 08 — Issuer and audience

test("rejects incorrect issuer and audience", () => {

    assertInvalid(
        customToken(
            {},
            { issuer: "untrusted-api" }
        )
    );

    assertInvalid(
        customToken(
            {},
            { audience: "untrusted-client" }
        )
    );

    assertInvalid(
        customToken(
            {},
            {
                audience: [
                    "nextent-college-client",
                    "another-client"
                ]
            }
        )
    );
});


// TEST 09 — Token purpose

test("rejects incorrect token purpose", () => {

    assertInvalid(
        customToken({
            token_use: "refresh"
        })
    );
});


// TEST 10 — Mandatory claim validation

test("rejects invalid mandatory claims", () => {

    for (const claims of [

        { sid: "invalid-session" },

        { sid: undefined },

        { ver: -1 },

        { ver: 1.5 },

        { ver: undefined },

        { token_use: undefined },

        {
            iat: Math.floor(
                Date.now() / 1000
            ) + 60
        }

    ]) {

        assertInvalid(
            customToken(claims)
        );
    }

    assertInvalid(
        customToken(
            {},
            { subject: "invalid-user" }
        )
    );

    assertInvalid(
        customToken(
            {},
            { jwtid: "invalid-token-id" }
        )
    );

    assertInvalid(
        customToken(
            {},
            { noTimestamp: true }
        )
    );
});


// TEST 11 — Mandatory expiration and TTL

test("rejects missing or excessive expiration", () => {

    const noExpiration = jwt.sign({

        sid: identity.sessionId,

        ver: 0,

        token_use: "access"

    }, secret, {

        algorithm: "HS256",

        issuer: "nextent-college-api",

        audience: "nextent-college-client",

        subject: identity.userId,

        jwtid: randomUUID()
    });

    assertInvalid(noExpiration);

    assertInvalid(
        customToken(
            {},
            { expiresIn: 3600 }
        )
    );
});


// TEST 12 — Invalid token input

test("rejects invalid token inputs", () => {

    for (const token of [

        null,

        undefined,

        12345,

        {},

        "",

        "invalid-token",

        "a".repeat(2049)

    ]) {

        assertInvalid(token);
    }
});


// TEST 13 — Invalid signing claims

test("rejects invalid signing claims", () => {

    for (const claims of [

        { userId: "invalid-id" },

        { sessionId: "invalid-session" },

        { authVersion: -1 },

        { authVersion: 1.5 },

        { authVersion: undefined }

    ]) {

        assert.throws(

            () => service.signAccessToken({

                ...identity,

                ...claims
            }),

            /Invalid access token claims/
        );
    }
});


// TEST 14 — Invalid secret configuration

test("rejects invalid signing configuration", () => {

    for (const value of [

        undefined,

        "",

        "weak-secret",

        "z".repeat(64),

        "a".repeat(64) + "\n"

    ]) {

        assert.throws(

            () => createTokenService({

                JWT_ACCESS_SECRET: value
            }),

            /Invalid JWT signing configuration/
        );
    }
});
