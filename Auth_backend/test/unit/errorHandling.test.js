
import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";

import { AppError } from "../../src/core/errors/AppError.js";
import { requestId } from "../../src/middleware/requestId.js";
import { notFound } from "../../src/middleware/notFound.js";
import {
    createErrorHandler
} from "../../src/middleware/errorHandler.js";

function setupApp() {

    const logs = [];

    const logger = {

        error(data, message) {
            logs.push({ data, message });
        }
    };

    const app = express();

    app.use(requestId);

    app.use(express.json({
        limit: "1kb"
    }));

    app.get("/success", (req, res) => {

        res.json({
            requestId: req.id
        });
    });

    app.get("/unauthorized", () => {

        throw new AppError(
            401,
            "INVALID_CREDENTIALS",
            "Invalid email or password"
        );
    });

    app.get("/forbidden", () => {

        throw new AppError(
            403,
            "FORBIDDEN",
            "Access denied"
        );
    });

    app.get("/unexpected", () => {

        throw new Error(
            "private-database-password"
        );
    });

    app.post("/body", (req, res) => {

        res.json({
            success: true
        });
    });

    app.use(notFound);

    app.use(createErrorHandler(logger));

    return { app, logs };
}

test("creates standardized application errors", () => {

    const error = new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid email or password"
    );

    assert.ok(error instanceof Error);
    assert.equal(error.statusCode, 401);
    assert.equal(error.code, "INVALID_CREDENTIALS");
});

test("rejects invalid error status codes", () => {

    assert.throws(
        () => new AppError(200, "INVALID", "Invalid"),
        TypeError
    );
});

test("generates a unique request ID", async () => {

    const { app } = setupApp();

    const first = await request(app)
        .get("/success")
        .expect(200);

    const second = await request(app)
        .get("/success")
        .expect(200);

    assert.ok(first.body.requestId);

    assert.notEqual(
        first.body.requestId,
        second.body.requestId
    );

    assert.equal(
        first.headers["x-request-id"],
        first.body.requestId
    );
});

test("does not trust client-supplied request IDs", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/success")
        .set("X-Request-ID", "untrusted-id")
        .expect(200);

    assert.notEqual(
        response.body.requestId,
        "untrusted-id"
    );
});

test("returns standardized 401 responses", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/unauthorized")
        .expect(401);

    assert.equal(response.body.success, false);

    assert.equal(
        response.body.error.code,
        "INVALID_CREDENTIALS"
    );

    assert.equal(
        response.body.requestId,
        response.headers["x-request-id"]
    );
});

test("returns standardized 403 responses", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/forbidden")
        .expect(403);

    assert.equal(
        response.body.error.code,
        "FORBIDDEN"
    );
});

test("returns 404 for unknown routes", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .get("/unknown")
        .expect(404);

    assert.equal(
        response.body.error.code,
        "ROUTE_NOT_FOUND"
    );
});

test("sanitizes and logs unexpected errors", async () => {

    const { app, logs } = setupApp();

    const response = await request(app)
        .get("/unexpected")
        .expect(500);

    assert.equal(
        response.body.error.code,
        "INTERNAL_SERVER_ERROR"
    );

    assert.equal(
        response.text.includes("private-database-password"),
        false
    );

    assert.equal(
        JSON.stringify(logs).includes(
            "private-database-password"
        ),
        false
    );

    assert.equal(logs.length, 1);

    assert.equal(
        logs[0].data.requestId,
        response.body.requestId
    );
});

test("handles malformed JSON requests", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .post("/body")
        .set("Content-Type", "application/json")
        .send('{"invalid":}')
        .expect(400);

    assert.equal(
        response.body.error.code,
        "INVALID_JSON"
    );
});

test("rejects oversized request bodies", async () => {

    const { app } = setupApp();

    const response = await request(app)
        .post("/body")
        .send({
            value: "a".repeat(2048)
        })
        .expect(413);

    assert.equal(
        response.body.error.code,
        "PAYLOAD_TOO_LARGE"
    );
});
