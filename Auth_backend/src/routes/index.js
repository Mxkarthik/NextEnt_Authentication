
import { Router } from "express";

import {
    createAuthRouter
} from "./auth/auth.routes.js";


export function createApiRouter(authRuntime) {

    const router = Router();

    router.use(

        "/auth",

        createAuthRouter(authRuntime)
    );


    return router;
}
