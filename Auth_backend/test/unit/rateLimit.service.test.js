
import test from "node:test";
import assert from "node:assert/strict";

import {
    createRateLimitService
} from "../../src/core/security/rateLimit.service.js";


function setup(response = [1, 60000]) {

    const calls = [];

    const redis = {

        async evalScript(script, options) {

            calls.push({ script, options });

            return response;
        }
    };

    return {

        redis,

        calls,

        service: createRateLimitService(redis)
    };
}


test("allows requests within IP rate limits", async () => {

    const { service, calls } = setup();

    const result =
        await service.checkIp("127.0.0.1");

    assert.equal(result.allowed, true);

    assert.equal(result.retryAfter, 60);

    assert.deepEqual(
        calls[0].options.arguments,
        ["60000"]
    );

    assert.match(calls[0].script, /INCR/);

    assert.match(calls[0].script, /PEXPIRE/);
});


test("rejects exceeded IP and account quotas", async () => {

    const ip = setup([61, 59000]);

    assert.equal(

        (await ip.service.checkIp(
            "127.0.0.1"
        )).allowed,

        false
    );

    const account = setup([11, 899001]);

    const result =
        await account.service.checkAccount(
            "admin@example.com"
        );

    assert.equal(result.allowed, false);

    assert.equal(result.retryAfter, 900);

    assert.deepEqual(

        account.calls[0].options.arguments,

        ["900000"]
    );
});


test("normalizes and hashes account identifiers", async () => {

    const { service, calls } = setup();

    await service.checkAccount(
        " ADMIN@Example.COM "
    );

    await service.checkAccount(
        "admin@example.com"
    );

    const first = calls[0].options.keys[0];

    const second = calls[1].options.keys[0];

    assert.equal(first, second);

    assert.equal(first.includes("@"), false);

    assert.match(
        first,
        /^nextent:login:v1:account:[a-f0-9]{64}$/
    );
});


test("fails closed when Redis is unavailable", async () => {

    const { service, redis } = setup();

    redis.evalScript = async () => {

        throw new Error("Redis unavailable");
    };

    await assert.rejects(

        () => service.checkIp("127.0.0.1"),

        error =>

            error.statusCode === 503 &&

            error.code ===
                "SECURITY_SERVICE_UNAVAILABLE"
    );
});


test("rejects invalid Redis responses", async () => {

    for (const response of [

        null,
        [],
        [0, 60000],
        [1, -1],
        ["1", "60000"]

    ]) {

        const { service } = setup(response);

        await assert.rejects(

            () => service.checkIp("127.0.0.1"),

            error => error.statusCode === 503
        );
    }
});
