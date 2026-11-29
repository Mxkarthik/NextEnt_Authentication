
import { AppError } from "../core/errors/AppError.js";

import {
    validateLogin
} from "../modules/auth/auth.validation.js";


export function createLoginRateLimit(rateLimitService) {

    function enforceLimit(result, res) {

        if (!result.allowed) {

            res.setHeader(
                "Retry-After",
                String(result.retryAfter)
            );

            throw new AppError(
                429,
                "RATE_LIMIT_EXCEEDED",
                "Too many login attempts. Try again later."
            );
        }
    }


    return async function loginRateLimit(req, res, next) {

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        try {

            // Step 1: Check IP quota
            const ipResult =
                await rateLimitService.checkIp(req.ip);

            enforceLimit(ipResult, res);


            // Step 2: Validate and normalize input
            const input = validateLogin(req.body);


            // Step 3: Check account quota
            const accountResult =
                await rateLimitService.checkAccount(
                    input.email
                );

            enforceLimit(accountResult, res);


            // Step 4: Forward validated input
            req.body = input;

            next();

        } catch (error) {

            next(error);
        }
    };
}
