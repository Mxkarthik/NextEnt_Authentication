import { Router } from "express";
import { createSubjectController } from "../../controllers/subjects/subject.controller.js";
import { ROLES, ROLE_VALUES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";
import { invalidSubjectId } from "../../modules/subjects/subject.validation.js";

export function createSubjectRouter({ authenticate, subjectService }) {
    const router = Router();
    const controller = createSubjectController(subjectService);
    const admin = authorizeRoles(ROLES.ADMIN);
    router.use((req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    router.use(authenticate, authorizeRoles(...ROLE_VALUES));
    router.route("/").post(admin, controller.create).get(controller.list);
    router.route("/:id").get(controller.get).patch(admin, controller.update)
        .delete(admin, controller.deactivate);
    router.patch("/:id/faculty", admin, controller.assignFaculty);
    router.get("/:id/students", authorizeRoles(ROLES.ADMIN, ROLES.FACULTY), controller.listStudents);
    router.use((error, req, res, next) => {
        next(error instanceof URIError && error.status === 400 ? invalidSubjectId() : error);
    });
    return router;
}
