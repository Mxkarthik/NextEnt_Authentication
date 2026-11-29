
import { createServer } from "node:http";
import { createApp } from "../app.js";

function closeHttpServer(server, timeoutMs) {

    return new Promise((resolve, reject) => {

        let forced = false;

        const timer = setTimeout(() => {

            forced = true;

            server.closeAllConnections();

        }, timeoutMs);

        server.close((error) => {

            clearTimeout(timer);

            if (error) {
                return reject(error);
            }

            resolve(forced);
        });
    });
}

export async function startServer({

    config,
    logger,
    database,
    host = "0.0.0.0"

}) {

    let server;
    let stage = "DATABASE_CONNECTION";

    try {

        await database.connect();

        stage = "DATABASE_READINESS";

        if (!(await database.isReady())) {

            throw new Error(
                "Database is not ready"
            );
        }

        stage = "APPLICATION_CREATION";

        const app = createApp({
            config,
            logger,
            database
        });

        server = createServer({

            requestTimeout: 30000,
            headersTimeout: 10000,
            keepAliveTimeout: 5000,
            connectionsCheckingInterval: 1000

        }, app);

        server.maxHeadersCount = 100;

        stage = "HTTP_LISTEN";

        await new Promise((resolve, reject) => {

            server.once("error", reject);

            server.listen(config.PORT, host, () => {

                server.off("error", reject);

                resolve();
            });
        });

        logger.info({

            event: "SERVER_STARTED",
            port: server.address().port

        }, "HTTP server started");

    } catch (error) {

        logger.error({

            event: "SERVER_STARTUP_FAILED",
            stage,
            errorCode:
                error.code === "EADDRINUSE"
                    ? "PORT_IN_USE"
                    : "STARTUP_FAILED"

        }, "Server startup failed");

        try {

            if (server?.listening) {

                await closeHttpServer(
                    server,
                    10000
                );
            }

        } finally {

            try {

                await database.disconnect();

            } catch {

                logger.error({

                    event: "DATABASE_CLEANUP_FAILED"

                }, "Database cleanup failed");
            }
        }

        throw new Error("Server startup failed");
    }

    let shutdownPromise;

    function shutdown(reason = "MANUAL") {

        if (shutdownPromise) {
            return shutdownPromise;
        }

        shutdownPromise = (async () => {

            logger.info({

                event: "SERVER_SHUTDOWN_STARTED",
                reason

            }, "Graceful shutdown started");

            let forced = false;

            try {

                forced = await closeHttpServer(
                    server,
                    10000
                );

                if (forced) {

                    logger.warn({

                        event: "HTTP_DRAIN_TIMEOUT"

                    }, "Forced HTTP connection closure");
                }

            } finally {

                await database.disconnect();
            }

            if (forced) {

                throw new Error(
                    "HTTP shutdown deadline exceeded"
                );
            }

            logger.info({

                event: "SERVER_SHUTDOWN_COMPLETED"

            }, "Graceful shutdown completed");

        })();

        return shutdownPromise;
    }

    return Object.freeze({
        server,
        shutdown
    });
}
