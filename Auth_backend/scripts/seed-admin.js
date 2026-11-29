
import "dotenv/config";

import {
    parseEnv
} from "../src/config/env.js";

import {
    createSessionModel
} from "../src/models/session.model.js";
import { createDepartmentModel } from "../src/models/department.model.js";
import { createSubjectModel } from "../src/models/subject.model.js";
import { createEnrollmentModel } from "../src/models/enrollment.model.js";
import { createAttendanceModel } from "../src/models/attendance.model.js";

import {
    createLogger
} from "../src/config/logger.js";

import {
    createDatabase
} from "../src/config/database.js";

import {
    createPasswordService
} from "../src/core/security/password.service.js";

import {
    createUserModel
} from "../src/models/user.model.js";

import {
    initializeIndexes
} from "../src/bootstrap/initializeIndexes.js";

import {
    provisionAdmin
} from "../src/bootstrap/provisionAdmin.js";


async function main() {

    const config = parseEnv(process.env);

    const logger = createLogger(config);

    const database = createDatabase(
        config,
        logger
    );

    const indexesOnly =
        process.argv.includes("--indexes-only");

    let stage = "DATABASE_CONNECTION";

    try {

        await database.connect();

        if (!(await database.isReady())) {

            throw new Error(
                "Database is not ready"
            );
        }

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

        stage = "INDEX_INITIALIZATION";

        await initializeIndexes(
            [User, Session, Department, Subject, Enrollment, Attendance],
            logger
        );

        if (indexesOnly) {

            logger.info({
                event: "INDEX_SETUP_COMPLETED"
            }, "Index setup completed");

            return;
        }

        stage = "ADMIN_PROVISIONING";

        const passwordService =
            createPasswordService(config);

        const result = await provisionAdmin({

            User,
            passwordService,

            fullName: process.env.ADMIN_NAME,

            email: process.env.ADMIN_EMAIL,

            password: process.env.ADMIN_PASSWORD
        });

        logger.info({

            event: "ADMIN_PROVISIONING_COMPLETED",
            status: result.status,
            userId: result.userId

        }, "Administrator provisioning completed");

    } catch {

        logger.error({

            event: "BOOTSTRAP_FAILED",
            stage

        }, "Bootstrap operation failed");

        process.exitCode = 1;

    } finally {

        delete process.env.ADMIN_PASSWORD;

        try {

            await database.disconnect();

        } catch {

            logger.error({
                event: "DATABASE_CLEANUP_FAILED"
            }, "Database cleanup failed");

            process.exitCode = 1;
        }
    }
}


main().catch(() => {

    console.error(
        "Bootstrap configuration or initialization failed"
    );

    process.exitCode = 1;
});
