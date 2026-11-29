
import "dotenv/config";
import {
    createAuthRuntime
} from "./bootstrap/auth.runtime.js";
import { parseEnv } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { createDatabase } from "./config/database.js";

import {
    startServer
} from "./bootstrap/startServer.js";

async function main() {

    const config = parseEnv(process.env);

    const logger = createLogger(config);

    const database = createDatabase(
        config,
        logger
    );

    const runtime = await startServer({

        config,
        logger,
        database,
        initializeAuth: createAuthRuntime
    });

    let stopping = false;

    async function stop(reason, exitCode = 0) {

        if (exitCode !== 0) {
            process.exitCode = 1;
        }

        if (stopping) {
            return;
        }

        stopping = true;

        const watchdog = setTimeout(() => {

            logger.fatal({

                event: "SHUTDOWN_DEADLINE_EXCEEDED"

            }, "Forced process termination");

            process.exit(1);

        }, 15000);

        try {

            await runtime.shutdown(reason);

        } catch {

            logger.error({

                event: "SERVER_SHUTDOWN_FAILED"

            }, "Graceful shutdown failed");

            process.exitCode = 1;

        } finally {

            clearTimeout(watchdog);
        }
    }

    process.on("SIGINT", () => {
        void stop("SIGINT");
    });

    process.on("SIGTERM", () => {
        void stop("SIGTERM");
    });

    runtime.server.on("error", () => {

        logger.error({

            event: "HTTP_SERVER_ERROR"

        }, "HTTP server encountered an error");

        void stop("HTTP_SERVER_ERROR", 1);
    });
}

main().catch(() => {

    console.error(
        "Application startup failed. Check configuration and infrastructure."
    );

    process.exitCode = 1;
});
