
import express from "express";
import helmet from "helmet";

import {
    requestId
} from "./middleware/requestId.js";

import {
    createHttpLogger
} from "./middleware/httpLogger.js";

import {
    notFound
} from "./middleware/notFound.js";

import {
    createErrorHandler
} from "./middleware/errorHandler.js";

import {
    createHealthRouter
} from "./modules/health/health.routes.js";

export function createApp({
    config,
    logger,
    database
}) {

    const app = express();

    // Application settings

    app.set("env", config.NODE_ENV);

    app.disable("x-powered-by");

    app.set("trust proxy", false);

    // Global middleware

    app.use(requestId);

    app.use(createHttpLogger(logger));

    app.use(helmet());

    app.use(express.json({
        limit: "100kb",
        strict: true
    }));

    // Application routes

    app.use(
        "/health",
        createHealthRouter(database)
    );

    // Future business modules
    // app.use("/api/v1/auth", authRouter);

    // Fallback and error handling

    app.use(notFound);

    app.use(createErrorHandler(logger));

    return app;
}
