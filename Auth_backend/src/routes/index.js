
import { Router } from "express";

import {
    createAuthRouter
} from "./auth/auth.routes.js";
import { createDepartmentRouter } from "./departments/department.routes.js";
import { createManagedUserRouter } from "./users/user.routes.js";
import { createSubjectRouter } from "./subjects/subject.routes.js";
import { createEnrollmentRouter } from "./enrollments/enrollment.routes.js";
import { createAttendanceRouter } from "./attendance/attendance.routes.js";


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
    if (authRuntime.subjectService) {
        router.use("/subjects", createSubjectRouter(authRuntime));
    }
    if (authRuntime.enrollmentService) {
        router.use("/enrollments", createEnrollmentRouter(authRuntime));
    }
    if (authRuntime.attendanceService) {
        router.use("/attendance", createAttendanceRouter(authRuntime));
    }
    return router;
}
