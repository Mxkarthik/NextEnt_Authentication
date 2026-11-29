
import { createRedis } from "../config/redis.js";

import {
    createUserModel
} from "../models/user.model.js";

import {
    createSessionModel
} from "../models/session.model.js";

import {
    createPasswordService
} from "../core/security/password.service.js";

import {
    createTokenService
} from "../core/security/token.service.js";

import {
    createRateLimitService
} from "../core/security/rateLimit.service.js";

import {
    createUserRepository
} from "../modules/auth/user.repository.js";

import {
    createSessionRepository
} from "../modules/auth/session.repository.js";

import {
    createAuthService
} from "../modules/auth/auth.service.js";
import { createAuthenticate } from "../middleware/authenticate.js";
import { createDepartmentModel } from "../models/department.model.js";
import { createDepartmentRepository } from "../modules/departments/department.repository.js";
import { createDepartmentService } from "../modules/departments/department.service.js";
import { createManagedUserRepository } from "../modules/users/user.repository.js";
import { createManagedUserService } from "../modules/users/user.service.js";
import { createSubjectModel } from "../models/subject.model.js";
import { createSubjectRepository } from "../modules/subjects/subject.repository.js";
import { createSubjectService } from "../modules/subjects/subject.service.js";
import { createEnrollmentModel } from "../models/enrollment.model.js";
import { createEnrollmentRepository } from "../modules/enrollments/enrollment.repository.js";
import { createEnrollmentService } from "../modules/enrollments/enrollment.service.js";
import { createAttendanceModel } from "../models/attendance.model.js";
import { createAttendanceRepository } from "../modules/attendance/attendance.repository.js";
import { createAttendanceService } from "../modules/attendance/attendance.service.js";


export async function createAuthRuntime({

    config,

    logger,

    database

}) {

    const redis = createRedis(config, logger);

    try {

        await redis.connect();


        // Database models
        const User = createUserModel(
            database.connection
        );

        const Session = createSessionModel(
            database.connection
        );
        const Department = createDepartmentModel(database.connection);
        const Subject = createSubjectModel(database.connection);
        const Enrollment = createEnrollmentModel(database.connection);
        const Attendance = createAttendanceModel(database.connection);


        // Repositories
        const userRepository =
            createUserRepository(User);

        const sessionRepository =
            createSessionRepository(Session);


        // Security services
        const passwordService =
            createPasswordService(config);

        const tokenService =
            createTokenService(config);

        const rateLimitService =
            createRateLimitService(redis);


        // Authentication business logic
        const authService =
            await createAuthService({

                userRepository,

                sessionRepository,

                passwordService,

                tokenService
            });


        const departments = createDepartmentRepository(Department, User);
        const subjects = createSubjectRepository(Subject);
        const users = createManagedUserRepository(User);
        const enrollments = createEnrollmentRepository(Enrollment, Subject, User);
        const departmentService = createDepartmentService(departments, subjects);
        const userManagementService = createManagedUserService({
            repository: users,
            departments,
            passwordService,
            subjects,
            enrollments
        });
        const subjectService = createSubjectService({ repository: subjects, departments, users, enrollments });
        const enrollmentService = createEnrollmentService({ repository: enrollments, departments, subjects, users });
        const attendanceService = createAttendanceService({
            repository: createAttendanceRepository(Attendance, Subject), departments, subjects, users, enrollments
        });

        logger.info({

            event: "AUTH_RUNTIME_INITIALIZED"

        }, "Authentication runtime initialized");


        return Object.freeze({

            authService,
            authenticate: createAuthenticate(authService),
            departmentService,
            userManagementService,
            subjectService,
            enrollmentService,
            attendanceService,

            rateLimitService,

            isReady: redis.isReady,

            close: redis.close
        });

    } catch {

        redis.close();

        throw new Error(
            "Authentication runtime initialization failed"
        );
    }
}
