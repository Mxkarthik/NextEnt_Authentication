import { Router } from "express";
import { ROLES, ROLE_VALUES } from "../../core/security/roles.js";
import { authorizeRoles } from "../../middleware/authorizeRoles.js";
import { createAttendanceController } from "../../controllers/attendance/attendance.controller.js";
import { invalidAttendanceId } from "../../modules/attendance/attendance.validation.js";

export function createAttendanceRouter({ authenticate, attendanceService }) {
    const router = Router();
    const faculty = authorizeRoles(ROLES.FACULTY);
    const controller = createAttendanceController(attendanceService);
    router.use((req, res, next) => {
        res.set("Cache-Control", "no-store");
        next();
    });
    router.use(authenticate, authorizeRoles(...ROLE_VALUES));
    router.route("/").get(controller.list).post(faculty, controller.mark);
    router.route("/:id").get(controller.get).patch(faculty, controller.correct);
    router.use((error, req, res, next) => {
        next(error instanceof URIError && error.status === 400 ? invalidAttendanceId() : error);
    });
    return router;
}
