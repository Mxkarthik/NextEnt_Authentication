
import mongoose from "mongoose";

export function createDatabase(
    config,
    logger,
    connection = mongoose.createConnection()
) {

    const options = {
        maxPoolSize: 10,
        minPoolSize: 0,
        maxConnecting: 2,

        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
        waitQueueTimeoutMS: 3000,
        maxIdleTimeMS: 60000,

        bufferCommands: false,

        autoIndex: config.NODE_ENV !== "production"
    };

    connection.on("connected", () => {

        logger.info({
            event: "DATABASE_CONNECTED"
        }, "MongoDB connected");
    });

    connection.on("disconnected", () => {

        logger.warn({
            event: "DATABASE_DISCONNECTED"
        }, "MongoDB disconnected");
    });

    connection.on("reconnected", () => {

        logger.info({
            event: "DATABASE_RECONNECTED"
        }, "MongoDB reconnected");
    });

    connection.on("error", () => {

        logger.error({
            event: "DATABASE_CONNECTION_ERROR"
        }, "MongoDB connection error");
    });

    async function connect() {

        if (connection.readyState === 1) {
            return connection;
        }

        try {

            await connection.openUri(
                config.MONGODB_URI,
                options
            );

            return connection;

        } catch {

            logger.error({
                event: "DATABASE_STARTUP_FAILED"
            }, "MongoDB startup connection failed");

            try {
                await connection.close();
            } catch {
                logger.error({
                    event: "DATABASE_CLEANUP_FAILED"
                }, "Database cleanup failed");
            }

            throw new Error(
                "MongoDB connection failed"
            );
        }
    }

    async function isReady() {

        if (
            connection.readyState !== 1 ||
            !connection.db
        ) {
            return false;
        }

        try {

            await connection.db.command(
                { ping: 1 },
                { timeoutMS: 2000 }
            );

            return true;

        } catch {

            return false;
        }
    }

    async function disconnect() {

        await connection.close();
    }

    return Object.freeze({
        connection,
        connect,
        isReady,
        disconnect
    });
}
