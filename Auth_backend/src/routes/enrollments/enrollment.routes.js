import { Router } from "express";
import { ROLES, ROLE_VALUES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";
import { createEnrollmentController } from "../../controllers/enrollments/enrollment.controller.js";
import { invalidEnrollmentId } from "../../modules/enrollments/enrollment.validation.js";

export function createEnrollmentRouter({ authenticate, enrollmentService }) {
    const router = Router();
    const admin = authorizeRoles(ROLES.ADMIN);
    const controller = createEnrollmentController(enrollmentService);
    router.use((req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    router.use(authenticate, authorizeRoles(...ROLE_VALUES));
    router.route("/").get(controller.list).post(admin, controller.create);
    router.route("/:id").get(controller.get).delete(admin, controller.deactivate);
    router.patch("/:id/status", admin, controller.changeStatus);
    router.use((error, req, res, next) => {
        next(error instanceof URIError && error.status === 400 ? invalidEnrollmentId() : error);
    });
    return router;
}
