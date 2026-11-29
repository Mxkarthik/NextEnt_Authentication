
import "dotenv/config";

import { parseEnv } from "../src/config/env.js";
import { createLogger } from "../src/config/logger.js";
import {
    createDatabase
} from "../src/config/database.js";

const config = parseEnv(process.env);
const logger = createLogger(config);

const database = createDatabase(
    config,
    logger
);

try {

    await database.connect();

    const ready = await database.isReady();

    logger.info({
        event: "DATABASE_VERIFICATION",
        ready
    }, "Database verification completed");

    if (!ready) {
        process.exitCode = 1;
    }

} catch {

    logger.error({
        event: "DATABASE_VERIFICATION_FAILED"
    }, "Database verification failed");

    process.exitCode = 1;

} finally {

    try {

        await database.disconnect();

    } catch {

        logger.error({
            event: "DATABASE_SHUTDOWN_FAILED"
        }, "Database shutdown failed");

        process.exitCode = 1;
    }
}
