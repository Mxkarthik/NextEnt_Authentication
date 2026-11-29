
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";

import {
    createLogger
} from "../../src/config/logger.js";

import {
    startServer
} from "../../src/bootstrap/startServer.js";

function setup() {

    const calls = [];

    const config = {
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
        PORT: 0
    };

    const logger = createLogger(config);

    const database = {

        async connect() {

            calls.push("connect");
        },

        async isReady() {

            calls.push("ready");

            return true;
        },

        async disconnect() {

            calls.push("disconnect");
        }
    };

    return {
        config,
        logger,
        database,
        host: "127.0.0.1",
        calls
    };
}

test("starts HTTP server after database initialization",
    async (t) => {

        const dependencies = setup();

        const runtime = await startServer(
            dependencies
        );

        t.after(() => runtime.shutdown());

        assert.equal(
            runtime.server.listening,
            true
        );

        assert.deepEqual(
            dependencies.calls,
            ["connect", "ready"]
        );
    }
);

test("serves health requests through real HTTP server",
    async (t) => {

        const runtime = await startServer(
            setup()
        );

        t.after(() => runtime.shutdown());

        const response = await request(
            runtime.server
        )
            .get("/health/live")
            .expect(200);

        assert.equal(
            response.body.data.status,
            "UP"
        );
    }
);

test("configures HTTP server timeouts",
    async (t) => {

        const runtime = await startServer(
            setup()
        );

        t.after(() => runtime.shutdown());

        assert.equal(
            runtime.server.requestTimeout,
            30000
        );

        assert.equal(
            runtime.server.headersTimeout,
            10000
        );

        assert.equal(
            runtime.server.keepAliveTimeout,
            5000
        );

        assert.equal(
            runtime.server.maxHeadersCount,
            100
        );
    }
);

test("rejects startup when database connection fails",
    async () => {

        const dependencies = setup();

        dependencies.database.connect =
            async () => {

                throw new Error(
                    "private-database-secret"
                );
            };

        await assert.rejects(

            () => startServer(dependencies),

            /^Error: Server startup failed$/
        );

        assert.ok(
            dependencies.calls.includes(
                "disconnect"
            )
        );
    }
);

test("rejects startup when database is not ready",
    async () => {

        const dependencies = setup();

        dependencies.database.isReady =
            async () => false;

        await assert.rejects(

            () => startServer(dependencies),

            /Server startup failed/
        );

        assert.ok(
            dependencies.calls.includes(
                "disconnect"
            )
        );
    }
);

test("gracefully closes HTTP server and database",
    async () => {

        const dependencies = setup();

        const runtime = await startServer(
            dependencies
        );

        await runtime.shutdown();

        assert.equal(
            runtime.server.listening,
            false
        );

        assert.equal(
            dependencies.calls.at(-1),
            "disconnect"
        );
    }
);

test("performs shutdown only once",
    async () => {

        const dependencies = setup();

        const runtime = await startServer(
            dependencies
        );

        const first = runtime.shutdown("FIRST");

        const second = runtime.shutdown("SECOND");

        assert.equal(first, second);

        await Promise.all([
            first,
            second
        ]);

        const disconnections =
            dependencies.calls.filter(
                (call) => call === "disconnect"
            );

        assert.equal(
            disconnections.length,
            1
        );
    }
);

test("handles port conflicts and cleans up database",
    async (t) => {

        const first = await startServer(
            setup()
        );

        t.after(() => first.shutdown());

        const dependencies = setup();

        dependencies.config.PORT =
            first.server.address().port;

        await assert.rejects(

            () => startServer(dependencies),

            /Server startup failed/
        );

        assert.ok(
            dependencies.calls.includes(
                "disconnect"
            )
        );

        assert.equal(
            first.server.listening,
            true
        );
    }
);
