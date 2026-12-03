
import { Router } from "express";

import {
    createAuthController 
} from "../../controllers/auth/auth.controller.js";

import {
    createLoginRateLimit
} from "../../middleware/loginRateLimit.js";
import { ROLE_VALUES } from "../../core/security/roles.js";
import { ROLES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";


export function createAuthRouter({

    authService,
    authenticate,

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


    router.get(
        "/me",
        (req, res, next) => {
            res.setHeader("Cache-Control", "no-store");
            next();
        },
        authenticate,
        authorizeRoles(...ROLE_VALUES),
        controller.me
    );

    router.post(
        "/logout",
        (req,res,next) => {
            res.setHeader("cache-control","no-store");
            next();
        },
        authenticate,
        authorizeRoles(...ROLE_VALUES),
        controller.logout
    )

    router.patch(
        "/change-password",
        (req,res,next) => {
            res.setHeader("cache-control" , "no-store");
            next();
        },
        authenticate,
        authorizeRoles(ROLES.ADMIN),
        controller.changePassword
    )
    return router;
}
