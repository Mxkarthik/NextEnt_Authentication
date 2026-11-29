
import { Router } from "express";

import {
    createAuthRouter
} from "./auth/auth.routes.js";
import { createDepartmentRouter } from "./departments/department.routes.js";
import { createManagedUserRouter } from "./users/user.routes.js";


export function createApiRouter(authRuntime) {

    const router = Router();

    router.use(

        "/auth",

        createAuthRouter(authRuntime)
    );


    if (authRuntime.departmentService) {
        router.use("/departments", createDepartmentRouter(authRuntime));
    }
    if (authRuntime.userManagementService) {
        router.use("/users", createManagedUserRouter(authRuntime));
    }
    return router;
}
