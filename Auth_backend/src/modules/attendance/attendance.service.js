import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { invalidAccessToken } from "../../core/security/token.service.js";
import {
    attendanceSchemas, collegeDateAt, validateAttendanceId, validateAttendanceInput
} from "./attendance.validation.js";

function serialize(record) {
    return {
        id: record._id.toString(),
        studentId: record.studentId.toString(),
        subjectId: record.subjectId.toString(),
        enrollmentId: record.enrollmentId.toString(),
        date: record.date,
        status: record.status,
        markedBy: record.markedBy.toString(),
        updatedBy: record.updatedBy.toString(),
        createdAt: record.createdAt,
        updatedAt: record.updatedAt
    };
}

function missingAttendance() {
    return new AppError(404, "ATTENDANCE_NOT_FOUND", "Attendance record not found");
}

function requireOwnedSubject(subject, auth, correcting) {
    if (!subject || subject.facultyId?.toString() !== auth.userId) {
        throw correcting ? missingAttendance() :
            new AppError(404, "SUBJECT_NOT_FOUND", "Assigned subject not found");
    }
    if (subject.isActive !== true) {
        throw correcting ? missingAttendance() :
            new AppError(409, "SUBJECT_INACTIVE", "Subject is inactive");
    }
}

export function createAttendanceService({ repository, departments, subjects, users, enrollments, now = () => new Date() }) {
    async function requireDependencies(studentId, subjectId, auth, session, expectedEnrollmentId) {
        const correcting = expectedEnrollmentId !== undefined;
        const current = await subjects.findById(subjectId, {}, session);
        requireOwnedSubject(current, auth, correcting);
        const departmentId = current.departmentId.toString();
        const department = await departments.lockById(departmentId, session);
        if (department?.isActive !== true) {
            throw new AppError(409, "DEPARTMENT_INACTIVE", "An active department is required");
        }
        const subject = await subjects.lockById(subjectId, session);
        requireOwnedSubject(subject, auth, correcting);

        const faculty = await users.lockById(auth.userId, session);
        if (!Number.isSafeInteger(auth.authVersion) || faculty?.authVersion !== auth.authVersion ||
            faculty?.isActive !== true || faculty.role !== ROLES.FACULTY) {
            throw invalidAccessToken();
        }
        if (faculty.departmentId?.toString() !== departmentId) {
            throw new AppError(409, "FACULTY_INELIGIBLE", "Faculty is outside the subject department");
        }
        if (studentId === auth.userId) {
            throw new AppError(409, "STUDENT_INELIGIBLE", "An active student in this department is required");
        }
        const student = await users.lockById(studentId, session);
        if (!student) {
            throw new AppError(404, "STUDENT_NOT_FOUND", "Student account not found");
        }
        if (student.isActive !== true || student.role !== ROLES.STUDENT ||
            student.departmentId?.toString() !== departmentId) {
            throw new AppError(409, "STUDENT_INELIGIBLE", "An active student in this department is required");
        }
        const enrollment = await enrollments.lockByPair(studentId, subjectId, session);
        if (enrollment?.isActive !== true ||
            (correcting && enrollment._id.toString() !== expectedEnrollmentId)) {
            throw new AppError(409, "ENROLLMENT_REQUIRED", "An active matching enrollment is required");
        }
        return enrollment._id;
    }

    async function mark(input, auth) {
        const fields = validateAttendanceInput(attendanceSchemas.create, input);
        if (fields.date > collegeDateAt(now())) {
            throw new AppError(400, "ATTENDANCE_FUTURE_DATE", "Attendance cannot be marked for a future date");
        }
        try {
            return await departments.withTransaction(async session => {
                const enrollmentId = await requireDependencies(fields.studentId, fields.subjectId, auth, session);
                const record = await repository.create({
                    ...fields, enrollmentId, markedBy: auth.userId, updatedBy: auth.userId
                }, session);
                return serialize(record);
            });
        } catch (error) {
            const keys = error.keyPattern ?? error.keyValue ?? {};
            if (error.code === 11000 && ["subjectId", "studentId", "date"].every(key => Object.hasOwn(keys, key))) {
                throw new AppError(409, "ATTENDANCE_ALREADY_MARKED", "Attendance has already been marked for this date");
            }
            throw error;
        }
    }

    async function list(input, auth) {
        const query = validateAttendanceInput(attendanceSchemas.list, input);
        const conflictingStudent = auth.role === ROLES.STUDENT &&
            query.studentId !== undefined && query.studentId !== auth.userId;
        const conflictingSubject = auth.role === ROLES.FACULTY && query.subjectId &&
            !await subjects.findById(query.subjectId, { facultyId: auth.userId, isActive: true });
        if (conflictingStudent || conflictingSubject) {
            throw new AppError(403, "ATTENDANCE_FILTER_FORBIDDEN", "Filters conflict with attendance access");
        }
        const { rows, total } = await repository.list(query, auth);
        return {
            attendance: rows.map(serialize),
            pagination: {
                page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit)
            }
        };
    }

    async function get(rawId, auth) {
        const record = await repository.findVisibleById(validateAttendanceId(rawId), auth);
        if (!record) {
            throw missingAttendance();
        }
        return serialize(record);
    }

    function correct(rawId, input, auth) {
        const id = validateAttendanceId(rawId);
        const { status } = validateAttendanceInput(attendanceSchemas.correction, input);
        return departments.withTransaction(async session => {
            const current = await repository.findForUpdate(id, session);
            if (!current) {
                throw missingAttendance();
            }
            await requireDependencies(current.studentId.toString(), current.subjectId.toString(),
                auth, session, current.enrollmentId.toString());
            if (current.status === status) {
                return serialize(current);
            }
            const record = await repository.correct(id, status, auth.userId, session);
            if (!record) {
                throw missingAttendance();
            }
            return serialize(record);
        });
    }

    return Object.freeze({ mark, list, get, correct });
}
