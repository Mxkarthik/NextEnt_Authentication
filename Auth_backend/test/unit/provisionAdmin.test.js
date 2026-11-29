
import test from "node:test";
import assert from "node:assert/strict";

import {
    ROLES
} from "../../src/core/security/roles.js";

import {
    provisionAdmin
} from "../../src/bootstrap/provisionAdmin.js";


function setup(existing = null) {

    const created = [];

    let storedUser = existing;

    let hashCalls = 0;

    const User = {

        async findOne() {

            return storedUser;
        },

        async create(data) {

            created.push(data);

            storedUser = {
                ...data,
                _id: "admin-id"
            };

            return storedUser;
        }
    };

    const passwordService = {

        validatePassword(password) {

            if (
                typeof password !== "string" ||
                password.length < 15
            ) {
                throw new Error(
                    "Invalid password"
                );
            }
        },

        async hashPassword() {

            hashCalls++;

            return "mock-password-hash";
        }
    };

    const input = {

        User,

        passwordService,

        fullName: "  Test Administrator  ",

        email: "  ADMIN@Example.COM  ",

        password: "SecurePassword123!"
    };

    return {

        input,

        User,

        created,

        getHashCalls: () => hashCalls
    };
}


test("provisions a new administrator", async () => {

    const { input, created } = setup();

    const result = await provisionAdmin(input);

    assert.equal(result.status, "CREATED");

    assert.equal(created.length, 1);

    assert.equal(created[0].role, ROLES.ADMIN);

    assert.equal(
        created[0].email,
        "admin@example.com"
    );

    assert.equal(
        created[0].fullName,
        "Test Administrator"
    );

    assert.equal(created[0].departmentId, null);

    assert.equal(created[0].isActive, true);

    assert.equal(created[0].authVersion, 0);
});


test("persists only the password hash", async () => {

    const { input, created } = setup();

    await provisionAdmin(input);

    assert.equal(
        created[0].passwordHash,
        "mock-password-hash"
    );

    assert.equal(
        Object.hasOwn(created[0], "password"),
        false
    );

    assert.equal(
        JSON.stringify(created).includes(
            input.password
        ),
        false
    );
});


test("repeated provisioning does not overwrite account",
    async () => {

        const {
            input,
            created,
            getHashCalls
        } = setup();

        const first =
            await provisionAdmin(input);

        const second =
            await provisionAdmin(input);

        assert.equal(first.status, "CREATED");

        assert.equal(
            second.status,
            "ALREADY_EXISTS"
        );

        assert.equal(created.length, 1);

        assert.equal(getHashCalls(), 1);

        assert.equal(
            first.userId,
            second.userId
        );
    }
);


test("does not promote existing faculty or students",
    async () => {

        for (const role of [
            ROLES.FACULTY,
            ROLES.STUDENT
        ]) {

            const { input, created } = setup({
                _id: "existing-user",
                role,
                isActive: true
            });

            await assert.rejects(

                () => provisionAdmin(input),

                /not an active administrator/
            );

            assert.equal(created.length, 0);
        }
    }
);


test("does not reactivate inactive administrators",
    async () => {

        const { input, created } = setup({

            _id: "inactive-admin",

            role: ROLES.ADMIN,

            isActive: false
        });

        await assert.rejects(

            () => provisionAdmin(input),

            /not an active administrator/
        );

        assert.equal(created.length, 0);
    }
);


test("rejects invalid administrator details", async () => {

    const { input, created } = setup();

    await assert.rejects(

        () => provisionAdmin({
            ...input,
            email: "invalid-email"
        }),

        /Invalid administrator identity/
    );

    assert.equal(created.length, 0);
});


test("rejects invalid administrator passwords", async () => {

    const { input, created } = setup();

    await assert.rejects(

        () => provisionAdmin({

            ...input,

            password: "short"
        }),

        /Invalid password/
    );

    assert.equal(created.length, 0);
});


test("handles concurrent duplicate email insertion",
    async () => {

        const { input, User } = setup();

        let lookups = 0;

        User.findOne = async () => {

            lookups++;

            if (lookups === 1) {
                return null;
            }

            return {
                _id: "concurrent-admin",
                role: ROLES.ADMIN,
                isActive: true
            };
        };

        User.create = async () => {

            const error =
                new Error("Duplicate key");

            error.code = 11000;

            throw error;
        };

        const result =
            await provisionAdmin(input);

        assert.equal(
            result.status,
            "ALREADY_EXISTS"
        );

        assert.equal(
            result.userId,
            "concurrent-admin"
        );

        assert.equal(lookups, 2);
    }
);


test("propagates unexpected database failures",
    async () => {

        const { input, User } = setup();

        User.create = async () => {

            throw new Error(
                "Database unavailable"
            );
        };

        await assert.rejects(

            () => provisionAdmin(input),

            /Database unavailable/
        );
    }
);
