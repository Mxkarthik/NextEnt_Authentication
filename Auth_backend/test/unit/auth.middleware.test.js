import test from "node:test";
import assert from "node:assert/strict";
import { ROLES } from "../../src/core/security/roles.js";
import { createAuthenticate } from "../../src/middleware/authenticate.js";
import { authorizeRoles } from "../../src/middleware/authorizeRoles.js";

test("authentication attaches the frozen service identity and safe profile", async t => {
    const identity = Object.freeze({
        userId: "user",
        sessionId: "session",
        role: ROLES.FACULTY,
        departmentId: "department",
        authVersion: 1
    });
    const profile = { id: "user", role: identity.role };
    const authenticate = t.mock.fn(async () => ({ identity, profile }));
    const middleware = createAuthenticate({ authenticate });
    const req = { headers: { authorization: "bearer abc.def.ghi" } };
    const res = { locals: {} };
    const next = t.mock.fn();

    await middleware(req, res, next);
    assert.deepEqual(authenticate.mock.calls[0].arguments, ["abc.def.ghi"]);
    assert.equal(req.auth, identity);
    assert.ok(Object.isFrozen(req.auth));
    assert.equal(res.locals.authenticatedUser, profile);
    assert.equal(next.mock.callCount(), 1);
});

test("authentication rejects duplicate Authorization headers", async () => {
    const authenticate = createAuthenticate({
        authenticate: () => assert.fail("Ambiguous headers must fail before verification")
    });
    const req = {
        headers: { authorization: "Bearer abc.def.ghi" },
        headersDistinct: { authorization: ["Bearer abc.def.ghi", "Bearer one.two.three"] }
    };
    await assert.rejects(
        authenticate(req, { setHeader() {} }, assert.fail),
        { statusCode: 401, code: "INVALID_ACCESS_TOKEN" }
    );
    assert.equal(req.auth, undefined);
});

test("role authorization allows a configured role", t => {
    const next = t.mock.fn();
    authorizeRoles(ROLES.ADMIN, ROLES.FACULTY)({
        auth: { role: ROLES.FACULTY }
    }, {}, next);
    assert.equal(next.mock.callCount(), 1);
});

test("role authorization rejects a user outside the allowed roles", () => {
    assert.throws(() => authorizeRoles(ROLES.ADMIN)({
        auth: { role: ROLES.STUDENT },
        headers: { "x-role": ROLES.ADMIN },
        body: { role: ROLES.ADMIN }
    }, {}, assert.fail), { statusCode: 403, code: "FORBIDDEN" });
});

test("role authorization requires authenticated identity", () => {
    assert.throws(
        () => authorizeRoles(ROLES.ADMIN)({}, { setHeader() {} }, assert.fail),
        { statusCode: 401, code: "AUTHENTICATION_REQUIRED" }
    );
});

test("role authorization rejects empty or invalid configuration at initialization", () => {
    assert.throws(() => authorizeRoles(), TypeError);
    assert.throws(() => authorizeRoles(ROLES.ADMIN, "SUPERADMIN"), TypeError);
    assert.throws(() => authorizeRoles([ROLES.ADMIN]), TypeError);
});
