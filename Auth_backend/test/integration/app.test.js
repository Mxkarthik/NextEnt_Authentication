
import test from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";

import request from "supertest";

import {
    createApp
} from "../../src/app.js";

import {
    createLogger
} from "../../src/config/logger.js";

function setupApp(ready = true) {

    const records = [];

    const destination = new Writable({

        write(chunk, encoding, callback) {

            records.push(chunk.toString());

            callback();
        }
    });

    const config = {
        NODE_ENV: "test",
        LOG_LEVEL: "info"
    };

    const logger = createLogger(
        config,
        destination
    );

    let readinessCalls = 0;

    const database = {

        async isReady() {

            readinessCalls++;

            return ready;
        }
    };

    const app = createApp({
        config,
        logger,
        database
    });

    return {
        app,
        records,
        database,
        getReadinessCalls: () =>
            readinessCalls
    };
}

test("creates an Express application", () => {

    const { app } = setupApp();

    assert.equal(typeof app, "function");

    assert.equal(
        typeof app.listen,
        "function"
    );
});

test("returns successful liveness response", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/health/live")
        .expect(200);

    assert.equal(response.body.success, true);
    assert.equal(response.body.data.status, "UP");
});

test("liveness does not depend on MongoDB", async () => {

    const {
        app,
        getReadinessCalls
    } = setupApp(false);

    await request(app)
        .get("/health/live")
        .expect(200);

    assert.equal(getReadinessCalls(), 0);
});

test("returns successful readiness response", async () => {

    const { app } = setupApp(true);

    const response = await request(app)
        .get("/health/ready")
        .expect(200);

    assert.equal(
        response.body.data.status,
        "READY"
    );
});

test("returns 503 when database is unavailable", async () => {

    const { app } = setupApp(false);

    const response = await request(app)
        .get("/health/ready")
        .expect(503);

    assert.equal(response.body.success, false);

    assert.equal(
        response.body.error.code,
        "SERVICE_NOT_READY"
    );
});

test("handles unexpected readiness failures safely", async () => {

    const { app, database } = setupApp();

    database.isReady = async () => {

        throw new Error("private-database-secret");
    };

    const response = await request(app)
        .get("/health/ready")
        .expect(503);

    assert.equal(
        response.text.includes(
            "private-database-secret"
        ),
        false
    );
});

test("includes request correlation ID", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/health/live")
        .expect(200);

    assert.ok(response.body.requestId);

    assert.equal(
        response.headers["x-request-id"],
        response.body.requestId
    );
});

test("applies HTTP security headers", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/health/live")
        .expect(200);

    assert.equal(
        response.headers["x-content-type-options"],
        "nosniff"
    );

    assert.equal(
        response.headers["x-powered-by"],
        undefined
    );
});

test("prevents health response caching", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/health/ready")
        .expect(200);

    assert.equal(
        response.headers["cache-control"],
        "no-store"
    );
});

test("returns standardized unknown route response", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/unknown")
        .expect(404);

    assert.equal(
        response.body.error.code,
        "ROUTE_NOT_FOUND"
    );
});

test("records safe structured HTTP logs", async () => {

    const { app, records } = setupApp();

    const response = await request(app)
        .get("/health/live?secret=private-query")
        .set(
            "Authorization",
            "Bearer private-token"
        )
        .set(
            "Cookie",
            "session=private-cookie"
        )
        .expect(200);

    const output = records.join("");

    assert.equal(
        output.includes("private-token"),
        false
    );

    assert.equal(
        output.includes("private-cookie"),
        false
    );

    assert.equal(
        output.includes("private-query"),
        false
    );

    const entries = output
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line));

    const entry = entries.find(
        (item) => item.msg ===
            "HTTP request completed"
    );

    assert.ok(entry);

    assert.equal(entry.res.statusCode, 200);

    assert.equal(
        entry.req.id,
        response.body.requestId
    );

    assert.equal(
        typeof entry.responseTime,
        "number"
    );
});
