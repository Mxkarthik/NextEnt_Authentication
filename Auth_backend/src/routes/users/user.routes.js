import { Router } from "express";
import { createManagedUserController } from "../../controllers/users/user.controller.js";
import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";

export function createManagedUserRouter({ authenticate, userManagementService }) {
    const router = Router();
    const controller = createManagedUserController(userManagementService);

    router.use(authenticate, authorizeRoles(ROLES.ADMIN));
    router.route("/").post(controller.create).get(controller.list);
    router.route("/:id").get(controller.get).patch(controller.updateProfile);
    router.patch("/:id/role", controller.changeRole);
    router.patch("/:id/status", controller.changeStatus);

    router.use((error, req, res, next) => {
        if (error instanceof URIError && error.status === 400) {
            return next(new AppError(400, "INVALID_USER_ID", "Invalid user ID"));
        }
        next(error);
    });

    return router;
}
