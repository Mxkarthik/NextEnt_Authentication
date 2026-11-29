
import test from "node:test";
import assert from "node:assert/strict";

import { parseEnv } from "../../src/config/env.js";

const validConfig = {
    MONGODB_URI: "mongodb://localhost:27017/college_test",
    JWT_ACCESS_SECRET: "a".repeat(64),
    REDIS_URL: "redis://127.0.0.1:6379",

};

test("applies default configuration values", () => {

    const config = parseEnv(validConfig);

    assert.equal(config.NODE_ENV, "development");
    assert.equal(config.PORT, 3000);
    assert.equal(config.LOG_LEVEL, "info");
});

test("converts port string into a number", () => {

    const config = parseEnv({
        ...validConfig,
        PORT: "8080"
    });

    assert.equal(config.PORT, 8080);
});

test("rejects missing MongoDB URI", () => {

    assert.throws(
        () => parseEnv({}),
        /MONGODB_URI/
    );
});

test("rejects invalid MongoDB URI", () => {

    assert.throws(
        () => parseEnv({
            MONGODB_URI: "invalid-uri"
        }),
        /MONGODB_URI/
    );
});

test("rejects invalid port values", () => {

    for (const port of ["0", "-1", "65536", "abc", "3.5", ""]) {

        assert.throws(
            () => parseEnv({
                ...validConfig,
                PORT: port
            }),
            /PORT/
        );
    }
});

test("rejects invalid NODE_ENV", () => {

    assert.throws(
        () => parseEnv({
            ...validConfig,
            NODE_ENV: "invalid"
        }),
        /NODE_ENV/
    );
});

test("rejects invalid log level", () => {

    assert.throws(
        () => parseEnv({
            ...validConfig,
            LOG_LEVEL: "invalid"
        }),
        /LOG_LEVEL/
    );
});

test("returns immutable configuration", () => {

    const config = parseEnv(validConfig);

    assert.equal(Object.isFrozen(config), true);

    assert.throws(() => {
        config.PORT = 5000;
    }, TypeError);
});

test("does not expose secrets in validation errors", () => {

    const secret = "private-test-secret";

    assert.throws(
        () => parseEnv({
            MONGODB_URI: secret
        }),
        (error) => {
            assert.match(error.message, /MONGODB_URI/);
            assert.equal(
                error.message.includes(secret),
                false
            );

            return true;
        }
    );
});

test("excludes unrelated environment variables", () => {

    const config = parseEnv({
        ...validConfig,
        UNRELATED_SECRET: "test-secret"
    });

    assert.equal(
        Object.hasOwn(config, "UNRELATED_SECRET"),
        false
    );
});


test("applies default and configured bcrypt cost", () => {

    const config = parseEnv(validConfig);

    assert.equal(config.BCRYPT_COST, 12);

    const customized = parseEnv({
        ...validConfig,
        BCRYPT_COST: "11"
    });

    assert.equal(customized.BCRYPT_COST, 11);
});


test("rejects invalid bcrypt cost values", () => {

    for (const cost of [
        "0",
        "9",
        "15",
        "abc",
        "10.5"
    ]) {

        assert.throws(
            () => parseEnv({
                ...validConfig,
                BCRYPT_COST: cost
            }),
            /BCRYPT_COST/
        );
    }
});


test("rejects missing JWT signing secret", () => {

    assert.throws(

        () => parseEnv({

            ...validConfig,

            JWT_ACCESS_SECRET: undefined
        }),

        /JWT_ACCESS_SECRET/
    );
});


test("rejects invalid JWT signing secrets", () => {

    for (const secret of [

        "",

        "weak-secret",

        "z".repeat(64),

        "a".repeat(64) + "\n"

    ]) {

        assert.throws(

            () => parseEnv({

                ...validConfig,

                JWT_ACCESS_SECRET: secret
            }),

            /JWT_ACCESS_SECRET/
        );
    }
});

test("rejects missing Redis configuration", () => {

    assert.throws(

        () => parseEnv({

            ...validConfig,

            REDIS_URL: undefined
        }),

        /REDIS_URL/
    );
});


test("rejects invalid Redis connection URLs", () => {

    for (const url of [

        "https://invalid.example.com",

        "REDIS_URL=rediss://example.com",

        "rediss://"

    ]) {

        assert.throws(

            () => parseEnv({

                ...validConfig,

                REDIS_URL: url
            }),

            /REDIS_URL/
        );
    }
});