import { AppError } from "../core/errors/AppError.js";
import { ROLE_VALUES } from "../core/security/roles.js";

export function authorizeRoles(...allowedRoles) {
    if (
        allowedRoles.length === 0 ||
        allowedRoles.some(role => !ROLE_VALUES.includes(role))
    ) {
        throw new TypeError("At least one supported role is required");
    }

    return function authorize(req, res, next) {
        if (!req.auth) {
            res.setHeader("WWW-Authenticate", "Bearer");
            throw new AppError(401, "AUTHENTICATION_REQUIRED", "Authentication required");
        }

        if (!allowedRoles.includes(req.auth.role)) {
            throw new AppError(403, "FORBIDDEN", "Insufficient permissions");
        }

        next();
    };
}
