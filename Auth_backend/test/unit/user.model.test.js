
import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
    ROLES
} from "../../src/core/security/roles.js";

import {
    createUserModel
} from "../../src/models/user.model.js";

const connection = mongoose.createConnection();

const User = createUserModel(connection);

// Structurally valid dummy bcrypt hash.
// Used only for schema validation tests.

const testHash = "$2b$12$" + "A".repeat(53);

const validUser = {
    fullName: "Test Administrator",
    email: "admin@example.com",
    passwordHash: testHash,
    role: ROLES.ADMIN
};


// TEST 01 — Valid administrator

test("creates a valid administrator document", async () => {

    const user = new User(validUser);

    await user.validate();

    assert.equal(user.role, ROLES.ADMIN);
    assert.equal(user.departmentId, null);
    assert.equal(user.isActive, true);
    assert.equal(user.authVersion, 0);
});


// TEST 02 — Identity normalization

test("normalizes email and full name", async () => {

    const user = new User({
        ...validUser,
        fullName: "  Test Administrator  ",
        email: "  ADMIN@Example.COM  "
    });

    await user.validate();

    assert.equal(
        user.email,
        "admin@example.com"
    );

    assert.equal(
        user.fullName,
        "Test Administrator"
    );
});


// TEST 03 — Required fields

test("rejects missing required identity fields", async () => {

    const user = new User({});

    await assert.rejects(
        () => user.validate(),
        (error) => {

            assert.ok(error.errors.fullName);
            assert.ok(error.errors.email);
            assert.ok(error.errors.passwordHash);
            assert.ok(error.errors.role);

            return true;
        }
    );
});


// TEST 04 — Email validation

test("rejects invalid email addresses", async () => {

    const user = new User({
        ...validUser,
        email: "invalid-email"
    });

    await assert.rejects(
        () => user.validate(),
        /email/
    );
});


// TEST 05 — Role validation

test("rejects unsupported roles", async () => {

    const user = new User({
        ...validUser,
        role: "SUPER_ADMIN"
    });

    await assert.rejects(
        () => user.validate(),
        /role/
    );
});


// TEST 06 — Mandatory department association

test("requires departments for faculty and students", async () => {

    for (const role of [
        ROLES.FACULTY,
        ROLES.STUDENT
    ]) {

        const user = new User({
            ...validUser,
            role
        });

        await assert.rejects(
            () => user.validate(),
            /departmentId/
        );
    }
});


// TEST 07 — Valid department association

test("accepts faculty and student department references", async () => {

    const departmentId =
        new mongoose.Types.ObjectId();

    for (const role of [
        ROLES.FACULTY,
        ROLES.STUDENT
    ]) {

        const user = new User({
            ...validUser,
            role,
            departmentId
        });

        await user.validate();

        assert.equal(
            user.departmentId.toString(),
            departmentId.toString()
        );
    }
});


// TEST 08 — Invalid ObjectId

test("rejects invalid department identifiers", async () => {

    const user = new User({
        ...validUser,
        role: ROLES.STUDENT,
        departmentId: "invalid-object-id"
    });

    await assert.rejects(
        () => user.validate(),
        /departmentId/
    );
});


// TEST 09 — Plaintext password protection

test("rejects plaintext passwords in passwordHash", async () => {

    const user = new User({
        ...validUser,
        passwordHash: "plaintext-password"
    });

    await assert.rejects(
        () => user.validate(),
        /passwordHash/
    );
});


// TEST 10 — Authentication version validation

test("rejects invalid authentication versions", async () => {

    for (const authVersion of [-1, 1.5]) {

        const user = new User({
            ...validUser,
            authVersion
        });

        await assert.rejects(
            () => user.validate(),
            /authVersion/
        );
    }
});


// TEST 11 — Sensitive field protection

test("protects sensitive fields during serialization", () => {

    const user = new User(validUser);

    const json = user.toJSON();

    assert.equal(json.passwordHash, undefined);
    assert.equal(json.authVersion, undefined);
    assert.equal(json.__v, undefined);

    assert.equal(
        json.email,
        validUser.email
    );

    assert.equal(
        User.schema.path("passwordHash")
            .options.select,
        false
    );
});


// TEST 12 — Index declaration and model reuse

test("declares unique email index and reuses model", () => {

    const indexes = User.schema.indexes();

    const emailIndex = indexes.find(
        ([fields, options]) =>
            fields.email === 1 &&
            options.unique === true
    );

    assert.ok(emailIndex);

    assert.equal(
        createUserModel(connection),
        User
    );
});
