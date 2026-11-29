
import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";

import {
    createLogger
} from "../../src/config/logger.js";

function setupLogger(level = "info") {

    const records = [];

    const destination = new Writable({

        write(chunk, encoding, callback) {

            records.push(chunk.toString());

            callback();
        }
    });

    const logger = createLogger(
        {
            NODE_ENV: "test",
            LOG_LEVEL: level
        },
        destination
    );

    return {
        logger,
        records
    };
}

test("produces structured JSON logs", () => {

    const { logger, records } = setupLogger();

    logger.info({
        event: "TEST_EVENT"
    }, "Test message");

    const record = JSON.parse(records[0]);

    assert.equal(record.event, "TEST_EVENT");
    assert.equal(record.msg, "Test message");
    assert.equal(record.level, 30);
    assert.equal(typeof record.time, "number");
});

test("includes service and instance metadata", () => {

    const { logger, records } = setupLogger();

    logger.info("Test");

    const record = JSON.parse(records[0]);

    assert.equal(
        record.service,
        "college-rbac-api"
    );

    assert.equal(record.environment, "test");
    assert.equal(record.pid, process.pid);
    assert.ok(record.instanceId);
});

test("filters logs below configured level", () => {

    const { logger, records } = setupLogger("info");

    logger.debug("Hidden debug message");
    logger.trace("Hidden trace message");
    logger.info("Visible info message");

    assert.equal(records.length, 1);

    assert.equal(
        JSON.parse(records[0]).msg,
        "Visible info message"
    );
});

test("supports configurable debug logging", () => {

    const { logger, records } = setupLogger("debug");

    logger.debug("Debug message");

    assert.equal(records.length, 1);
    assert.equal(JSON.parse(records[0]).level, 20);
});

test("redacts sensitive authentication fields", () => {

    const { logger, records } = setupLogger();

    logger.info({
        password: "private-password",
        passwordHash: "private-hash",
        accessToken: "private-access-token",
        refreshToken: "private-refresh-token",
        otp: "123456"
    });

    const record = JSON.parse(records[0]);

    for (const field of [
        "password",
        "passwordHash",
        "accessToken",
        "refreshToken",
        "otp"
    ]) {
        assert.equal(
            record[field],
            "[REDACTED]"
        );
    }

    assert.equal(
        records[0].includes("private-password"),
        false
    );
});

test("redacts configured nested sensitive fields", () => {

    const { logger, records } = setupLogger();

    logger.info({
        user: {
            id: "student-1",
            passwordHash: "private-hash"
        }
    });

    const record = JSON.parse(records[0]);

    assert.equal(record.user.id, "student-1");

    assert.equal(
        record.user.passwordHash,
        "[REDACTED]"
    );
});

test("redacts sensitive HTTP request properties", () => {

    const { logger, records } = setupLogger();

    logger.info({
        req: {
            method: "POST",
            url: "/login?secret=private-secret",
            headers: {
                authorization: "Bearer private-token"
            },
            body: {
                password: "private-password"
            }
        }
    });

    const record = JSON.parse(records[0]);

    assert.equal(record.req.method, "POST");
    assert.equal(record.req.headers, "[REDACTED]");
    assert.equal(record.req.body, "[REDACTED]");
    assert.equal(record.req.url, "[REDACTED]");
});

test("redacts configuration and raw error fields", () => {

    const { logger, records } = setupLogger();

    logger.error({
        config: {
            MONGODB_URI: "private-database-uri"
        },
        error: {
            message: "private-error-details"
        }
    }, "Operation failed");

    const record = JSON.parse(records[0]);

    assert.equal(record.config, "[REDACTED]");
    assert.equal(record.error, "[REDACTED]");

    assert.equal(
        records[0].includes("private-database-uri"),
        false
    );
});

test("silent level disables logging", () => {

    const { logger, records } = setupLogger("silent");

    logger.info("Hidden info");
    logger.fatal("Hidden fatal");

    assert.equal(records.length, 0);
});
