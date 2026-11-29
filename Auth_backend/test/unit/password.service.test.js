
import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";

import {
    createPasswordService
} from "../../src/core/security/password.service.js";


const service = createPasswordService({
    BCRYPT_COST: 10
});

const validPassword =
    "SecurePassword123!";


test("generates a valid bcrypt password hash", async () => {

    const hash = await service.hashPassword(
        validPassword
    );

    assert.equal(hash.length, 60);

    assert.match(hash, /^\$2[ab]\$10\$/);

    assert.notEqual(hash, validPassword);

    assert.equal(bcrypt.getRounds(hash), 10);
});


test("generates different hashes for identical passwords",
    async () => {

        const first =
            await service.hashPassword(validPassword);

        const second =
            await service.hashPassword(validPassword);

        assert.notEqual(first, second);

        assert.equal(
            await service.verifyPassword(
                validPassword,
                first
            ),
            true
        );

        assert.equal(
            await service.verifyPassword(
                validPassword,
                second
            ),
            true
        );
    }
);


test("verifies correct passwords", async () => {

    const hash =
        await service.hashPassword(validPassword);

    const valid = await service.verifyPassword(
        validPassword,
        hash
    );

    assert.equal(valid, true);
});


test("rejects incorrect passwords", async () => {

    const hash =
        await service.hashPassword(validPassword);

    const valid = await service.verifyPassword(
        "IncorrectPassword123!",
        hash
    );

    assert.equal(valid, false);
});


test("rejects passwords below minimum length",
    async () => {

        await assert.rejects(
            () => service.hashPassword("Short123"),
            (error) =>
                error.code === "WEAK_PASSWORD" &&
                error.statusCode === 400
        );
    }
);


test("enforces the 72-byte bcrypt boundary",
    async () => {

        const valid = "a".repeat(72);

        const invalid = "a".repeat(73);

        const hash =
            await service.hashPassword(valid);

        assert.equal(
            await service.verifyPassword(valid, hash),
            true
        );

        assert.equal(
            await service.verifyPassword(invalid, hash),
            false
        );

        await assert.rejects(
            () => service.hashPassword(invalid),
            (error) =>
                error.code === "INVALID_PASSWORD"
        );
    }
);


test("enforces UTF-8 byte limits for Unicode passwords",
    async () => {

        const valid = "🔒".repeat(18);

        const invalid = "🔒".repeat(19);

        assert.equal(
            Buffer.byteLength(valid, "utf8"),
            72
        );

        assert.doesNotThrow(
            () => service.validatePassword(valid)
        );

        await assert.rejects(
            () => service.hashPassword(invalid),
            (error) =>
                error.code === "INVALID_PASSWORD"
        );
    }
);


test("rejects invalid password input types", async () => {

    for (const input of [
        null,
        undefined,
        12345,
        {},
        [],
        "",
        "Password\0WithNullCharacter",
        "\uD800"
    ]) {

        await assert.rejects(
            () => service.hashPassword(input),
            (error) =>
                error.code === "INVALID_PASSWORD"
        );
    }
});


test("preserves password whitespace and case",
    async () => {

        const password = " SecurePassword123! ";

        const hash =
            await service.hashPassword(password);

        assert.equal(
            await service.verifyPassword(
                password,
                hash
            ),
            true
        );

        assert.equal(
            await service.verifyPassword(
                password.trim(),
                hash
            ),
            false
        );

        assert.equal(
            await service.verifyPassword(
                password.toLowerCase(),
                hash
            ),
            false
        );
    }
);


test("rejects malformed and unsupported hashes safely",
    async () => {

        for (const hash of [
            null,
            undefined,
            "plaintext-password",
            "$2b$31$" + "A".repeat(53)
        ]) {

            assert.equal(
                await service.verifyPassword(
                    validPassword,
                    hash
                ),
                false
            );
        }
    }
);


test("detects outdated bcrypt cost factors",
    async () => {

        const hash =
            await service.hashPassword(validPassword);

        const upgradedService =
            createPasswordService({
                BCRYPT_COST: 12
            });

        assert.equal(
            service.needsRehash(hash),
            false
        );

        assert.equal(
            upgradedService.needsRehash(hash),
            true
        );

        assert.throws(
            () => service.needsRehash("invalid"),
            /Unsupported password hash/
        );
    }
);


test("rejects invalid bcrypt cost configuration", () => {

    for (const cost of [
        0,
        9,
        15,
        10.5,
        "12",
        undefined
    ]) {

        assert.throws(
            () => createPasswordService({
                BCRYPT_COST: cost
            }),
            /Invalid bcrypt cost configuration/
        );
    }
});
