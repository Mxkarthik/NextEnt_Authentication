
import pinoHttp from "pino-http";

export function createHttpLogger(logger) {

    return pinoHttp({

        logger,

        genReqId: (req) => req.id,

        wrapSerializers: false,

        serializers: {

            req: (req) => ({
                id: req.id,
                method: req.method
            }),

            res: (res) => ({
                statusCode: res.statusCode
            }),

            err: () => ({
                type: "HTTP_REQUEST_ERROR"
            })
        },

        customLogLevel: (req, res, err) => {

            if (err || res.statusCode >= 500) {
                return "error";
            }

            if (res.statusCode >= 400) {
                return "warn";
            }

            return "info";
        },

        customSuccessMessage: () =>
            "HTTP request completed",

        customErrorMessage: () =>
            "HTTP request failed"
    });
}
