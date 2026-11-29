
import { AppError } from "../core/errors/AppError.js";

export function createErrorHandler(logger) {

    return function errorHandler(err, req, res, next) {

        if (res.headersSent) {
            return next(err);
        }

        let statusCode = 500;
        let code = "INTERNAL_SERVER_ERROR";
        let message = "An unexpected error occurred";

        if (err instanceof AppError) {

            statusCode = err.statusCode;
            code = err.code;
            message = err.message;

        } else if (err.type === "entity.parse.failed") {

            statusCode = 400;
            code = "INVALID_JSON";
            message = "Request body contains invalid JSON";

        } else if (err.type === "entity.too.large") {

            statusCode = 413;
            code = "PAYLOAD_TOO_LARGE";
            message = "Request body exceeds the allowed size";
        }

        if (statusCode >= 500) {

            logger.error({
                event: "REQUEST_FAILED",
                requestId: req.id,
                statusCode,
                errorCode: code
            }, "HTTP request failed");
        }

        return res.status(statusCode).json({

            success: false,

            error: {
                code,
                message
            },

            requestId: req.id
        });
    };
}
