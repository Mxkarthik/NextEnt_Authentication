
import test from "node:test";
import assert from "node:assert/strict";

import {
    initializeIndexes
} from "../../src/bootstrap/initializeIndexes.js";


const logger = {
    info() {},
    error() {}
};


test("initializes indexes for supplied models", async () => {

    const calls = [];

    const models = [
        {
            modelName: "User",

            async createIndexes() {
                calls.push("User");
            }
        },
        {
            modelName: "Session",

            async createIndexes() {
                calls.push("Session");
            }
        },
        {
            modelName: "Department",
            async createIndexes() {
                calls.push("Department");
            }
        }
    ];

    await initializeIndexes(models, logger);

    assert.deepEqual(
        calls,
        ["User", "Session", "Department"]
    );
});


test("supports repeated index initialization", async () => {

    let calls = 0;

    const model = {
        modelName: "User",

        async createIndexes() {
            calls++;
        }
    };

    await initializeIndexes([model], logger);

    await initializeIndexes([model], logger);

    assert.equal(calls, 2);
});


test("fails safely when index creation fails", async () => {

    const model = {
        modelName: "User",

        async createIndexes() {

            throw new Error(
                "private-database-details"
            );
        }
    };

    await assert.rejects(

        () => initializeIndexes(
            [model],
            logger
        ),

        /^Error: Database index initialization failed$/
    );
});
