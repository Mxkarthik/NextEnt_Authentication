
export class AppError extends Error {

    constructor(statusCode, code, message) {

        super(message);

        if (
            !Number.isInteger(statusCode) ||
            statusCode < 400 ||
            statusCode > 599
        ) {
            throw new TypeError(
                "Invalid application error status"
            );
        }

        this.name = "AppError";
        this.statusCode = statusCode;
        this.code = code;

        Error.captureStackTrace(this, this.constructor);
    }
}
