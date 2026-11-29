
import { createClient } from "redis";


async function withTimeout(operation, timeoutMs = 3000) {

    let timer;

    try {

        return await Promise.race([

            Promise.resolve().then(operation),

            new Promise((_, reject) => {

                timer = setTimeout(() => {

                    reject(
                        new Error("Redis command timeout")
                    );

                }, timeoutMs);
            })
        ]);

    } finally {

        clearTimeout(timer);
    }
}


export function createRedis(config, logger) {

    const client = createClient({

        url: config.REDIS_URL,

        disableOfflineQueue: true,

        commandsQueueMaxLength: 1000,

        socket: {

            connectTimeout: 5000,

            reconnectStrategy: false
        }
    });


    client.on("error", () => {

        logger.error({

            event: "REDIS_CONNECTION_ERROR"

        }, "Redis connection error");
    });


    async function connect() {

        if (client.isReady) {
            return;
        }

        try {

            await client.connect();

            const pong = await withTimeout(

                () => client.withAbortSignal(
                    AbortSignal.timeout(3000)
                ).ping()
            );

            if (pong !== "PONG") {

                throw new Error("Redis readiness failed");
            }

            logger.info({

                event: "REDIS_CONNECTED"

            }, "Redis connected");

        } catch {

            close();

            throw new Error("Redis connection failed");
        }
    }


    async function isReady() {

        if (!client.isReady) {
            return false;
        }

        try {

            return await withTimeout(

                () => client.withAbortSignal(
                    AbortSignal.timeout(3000)
                ).ping()

            ) === "PONG";

        } catch {

            return false;
        }
    }


    async function evalScript(script, options) {

        if (!client.isReady) {

            throw new Error("Redis is unavailable");
        }

        return withTimeout(

            () => client.withAbortSignal(

                AbortSignal.timeout(3000)

            ).eval(script, options)
        );
    }


    function close() {

        if (client.isOpen) {

            client.destroy();
        }
    }


    return Object.freeze({

        connect,

        isReady,

        evalScript,

        close
    });
}
