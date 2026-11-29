
import { AppError } from "../core/errors/AppError.js";

export function notFound(req, res, next) {

    next(
        new AppError(
            404,
            "ROUTE_NOT_FOUND",
            "The requested endpoint does not exist"
        )
    );
}
