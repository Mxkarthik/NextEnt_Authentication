
import { Router } from "express";

import {
    createAuthRouter
} from "./auth/auth.routes.js";
import { createDepartmentRouter } from "./departments/department.routes.js";


export function createApiRouter(authRuntime) {

    const router = Router();

    router.use(

        "/auth",

        createAuthRouter(authRuntime)
    );


    if (authRuntime.departmentService) {
        router.use("/departments", createDepartmentRouter(authRuntime));
    }
    return router;
}
