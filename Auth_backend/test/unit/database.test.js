
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

import {
    createDatabase
} from "../../src/config/database.js";

function setup() {

    const logs = [];

    const logger = {
        info(data) {
            logs.push(data);
        },
        warn(data) {
            logs.push(data);
        },
        error(data) {
            logs.push(data);
        }
    };

    const connection = new EventEmitter();

    connection.readyState = 0;

    connection.openUri = async (uri, options) => {

        connection.receivedUri = uri;
        connection.receivedOptions = options;
        connection.readyState = 1;

        connection.emit("connected");

        return connection;
    };

    connection.close = async () => {

        connection.readyState = 0;

        connection.emit("disconnected");
    };

    connection.db = {

        command: async () => ({
            ok: 1
        })
    };

    const config = {
        NODE_ENV: "test",
        MONGODB_URI:
            "mongodb://localhost:27017/college_test"
    };

    const database = createDatabase(
        config,
        logger,
        connection
    );

    return {
        database,
        connection,
        logger,
        config,
        logs
    };
}

test("establishes database connection", async () => {

    const { database, connection } = setup();

    const result = await database.connect();

    assert.equal(result, connection);
    assert.equal(connection.readyState, 1);
});

test("applies connection pool configuration", async () => {

    const { database, connection } = setup();

    await database.connect();

    const options = connection.receivedOptions;

    assert.equal(options.maxPoolSize, 10);
    assert.equal(options.minPoolSize, 0);
    assert.equal(options.maxConnecting, 2);
    assert.equal(options.bufferCommands, false);
    assert.equal(options.serverSelectionTimeoutMS, 5000);
    assert.equal(options.waitQueueTimeoutMS, 3000);
});

test("reuses an established connection", async () => {

    const { database, connection } = setup();

    let calls = 0;

    connection.openUri = async () => {

        calls++;
        connection.readyState = 1;
    };

    await database.connect();
    await database.connect();

    assert.equal(calls, 1);
});

test("rejects startup connection failure safely", async () => {

    const {
        database,
        connection,
        logs
    } = setup();

    connection.openUri = async () => {

        throw new Error(
            "private-database-credentials"
        );
    };

    await assert.rejects(
        () => database.connect(),
        /^Error: MongoDB connection failed$/
    );

    assert.equal(
        JSON.stringify(logs).includes(
            "private-database-credentials"
        ),
        false
    );
});

test("returns false when database is disconnected", async () => {

    const { database } = setup();

    assert.equal(
        await database.isReady(),
        false
    );
});

test("returns true when database ping succeeds", async () => {

    const { database } = setup();

    await database.connect();

    assert.equal(
        await database.isReady(),
        true
    );
});

test("returns false when database ping fails", async () => {

    const { database, connection } = setup();

    await database.connect();

    connection.db.command = async () => {

        throw new Error("Database unavailable");
    };

    assert.equal(
        await database.isReady(),
        false
    );
});

test("closes database connection", async () => {

    const { database, connection } = setup();

    await database.connect();
    await database.disconnect();

    assert.equal(connection.readyState, 0);
});

test("logs database lifecycle events", async () => {

    const {
        database,
        connection,
        logs
    } = setup();

    await database.connect();

    connection.emit("reconnected");

    await database.disconnect();

    const events = logs.map(
        (entry) => entry.event
    );

    assert.ok(
        events.includes("DATABASE_CONNECTED")
    );

    assert.ok(
        events.includes("DATABASE_RECONNECTED")
    );

    assert.ok(
        events.includes("DATABASE_DISCONNECTED")
    );
});

test("disables automatic indexes in production", async () => {

    const {
        connection,
        config,
        logger
    } = setup();

    // Use a separate connection for this manager.
    const productionConnection = new EventEmitter();

    productionConnection.readyState = 0;

    productionConnection.openUri =
        connection.openUri;

    productionConnection.openUri = async (
        uri,
        options
    ) => {

        productionConnection.receivedOptions =
            options;

        productionConnection.readyState = 1;
    };

    const database = createDatabase(
        {
            ...config,
            NODE_ENV: "production"
        },
        logger,
        productionConnection
    );

    await database.connect();

    assert.equal(
        productionConnection.receivedOptions.autoIndex,
        false
    );
});
