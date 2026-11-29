import { Router } from "express";
import { createDepartmentController } from "../../controllers/departments/department.controller.js";
import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";

export function createDepartmentRouter({ authenticate, departmentService }) {
    const router = Router();
    const controller = createDepartmentController(departmentService);

    router.use(authenticate, authorizeRoles(ROLES.ADMIN));
    router.route("/")
        .post(controller.create)
        .get(controller.list);
    router.route("/:id")
        .get(controller.get)
        .patch(controller.update)
        .delete(controller.deactivate);

    router.use((error, req, res, next) => {
        if (error instanceof URIError && error.status === 400) {
            return next(new AppError(400, "INVALID_DEPARTMENT_ID", "Invalid department ID"));
        }
        next(error);
    });

    return router;
}
