import { AppError } from "../core/errors/AppError.js";
import { invalidAccessToken } from "../core/security/token.service.js";

const BEARER_JWT = /^Bearer +([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i;

export function createAuthenticate(authService) {
    return async function authenticate(req, res, next) {
        const header = req.headers.authorization;
        const token = typeof header === "string" && BEARER_JWT.exec(header)?.[1];

        try {
            if (!token || req.headersDistinct?.authorization?.length > 1) {
                throw invalidAccessToken();
            }

            const { identity, profile } = await authService.authenticate(token);
            req.auth = identity;
            res.locals.authenticatedUser = profile;
        } catch (error) {
            if (error instanceof AppError && error.statusCode === 401) {
                res.setHeader("WWW-Authenticate", "Bearer");
            }
            throw error;
        }

        next();
    };
}
