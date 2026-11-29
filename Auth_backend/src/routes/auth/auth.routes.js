
import { Router } from "express";

import {
    createAuthController
} from "../../controllers/auth/auth.controller.js";

import {
    createLoginRateLimit
} from "../../middleware/loginRateLimit.js";


export function createAuthRouter({

    authService,

    rateLimitService

}) {

    const router = Router();

    const controller =
        createAuthController(authService);

    const loginRateLimit =
        createLoginRateLimit(rateLimitService);


    router.post(

        "/login",

        loginRateLimit,

        controller.login
    );


    return router;
}
