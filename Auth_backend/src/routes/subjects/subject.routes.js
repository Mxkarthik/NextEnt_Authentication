import { Router } from "express";
import { createSubjectController } from "../../controllers/subjects/subject.controller.js";
import { ROLES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";
import { invalidSubjectId } from "../../modules/subjects/subject.validation.js";

export function createSubjectRouter({ authenticate, subjectService }) {
    const router = Router();
    const controller = createSubjectController(subjectService);
    const admin = authorizeRoles(ROLES.ADMIN);
    const read = authorizeRoles(ROLES.ADMIN, ROLES.FACULTY);

    router.use(authenticate, read);
    router.route("/").post(admin, controller.create).get(controller.list);
    router.route("/:id").get(controller.get).patch(admin, controller.update)
        .delete(admin, controller.deactivate);
    router.patch("/:id/faculty", admin, controller.assignFaculty);
    router.use((error, req, res, next) => {
        next(error instanceof URIError && error.status === 400 ? invalidSubjectId() : error);
    });
    return router;
}
