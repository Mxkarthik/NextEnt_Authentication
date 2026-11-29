import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { enrollmentSchemas, validateEnrollmentId, validateEnrollmentInput } from "./enrollment.validation.js";

function requireEnrollment(enrollment) {
    if (!enrollment) {
        throw new AppError(404, "ENROLLMENT_NOT_FOUND", "Enrollment not found");
    }
    return enrollment;
}

function serializeEnrollment(enrollment) {
    return {
        id: enrollment._id.toString(),
        studentId: enrollment.studentId.toString(),
        subjectId: enrollment.subjectId.toString(),
        isActive: enrollment.isActive,
        createdAt: enrollment.createdAt,
        updatedAt: enrollment.updatedAt
    };
}

function enrollmentConflict() {
    return new AppError(409, "ENROLLMENT_CONFLICT", "Student is already registered for this subject");
}

export function createEnrollmentService({ repository, departments, subjects, users }) {
    async function requireEligibleDependencies(studentId, subjectId, session) {
        const current = await subjects.findById(subjectId, {}, session);
        if (!current) {
            throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found");
        }
        const departmentId = current.departmentId.toString();
        const department = await departments.lockById(departmentId, session);
        if (!department) {
            throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found");
        }
        if (department.isActive !== true) {
            throw new AppError(409, "DEPARTMENT_INACTIVE", "Department is inactive");
        }
        const subject = await subjects.lockById(subjectId, session);
        if (!subject) {
            throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found");
        }
        if (subject.isActive !== true) {
            throw new AppError(409, "SUBJECT_INACTIVE", "Subject is inactive");
        }
        const student = await users.lockById(studentId, session);
        if (!student) {
            throw new AppError(404, "STUDENT_NOT_FOUND", "Student account not found");
        }
        if (student.isActive !== true || student.role !== ROLES.STUDENT ||
            student.departmentId?.toString() !== departmentId) {
            throw new AppError(409, "STUDENT_INELIGIBLE", "An active student account in this department is required");
        }
    }

    async function create(input) {
        const fields = validateEnrollmentInput(enrollmentSchemas.create, input);
        try {
            return await departments.withTransaction(async session => {
                if (await repository.hasPair(fields, session)) {
                    throw enrollmentConflict();
                }
                await requireEligibleDependencies(fields.studentId, fields.subjectId, session);
                return serializeEnrollment(await repository.create({ ...fields, isActive: true }, session));
            });
        } catch (error) {
            const keys = error.keyPattern ?? error.keyValue ?? {};
            if (error.code === 11000 && Object.hasOwn(keys, "studentId") && Object.hasOwn(keys, "subjectId")) {
                throw enrollmentConflict();
            }
            throw error;
        }
    }

    async function list(input, auth) {
        const query = validateEnrollmentInput(enrollmentSchemas.list, input);
        const conflictingStudent = auth.role === ROLES.STUDENT &&
            query.studentId !== undefined && query.studentId !== auth.userId;
        const conflictingSubject = auth.role === ROLES.FACULTY && query.subjectId &&
            !await subjects.findById(query.subjectId, { facultyId: auth.userId, isActive: true });
        if (conflictingStudent || conflictingSubject || (auth.role !== ROLES.ADMIN && query.isActive === false)) {
            throw new AppError(403, "ENROLLMENT_FILTER_FORBIDDEN", "Filters conflict with enrollment access");
        }
        const { rows, total } = await repository.list(query, auth);
        return {
            enrollments: rows.map(serializeEnrollment),
            pagination: {
                page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit)
            }
        };
    }

    async function get(rawId, auth) {
        const id = validateEnrollmentId(rawId);
        return serializeEnrollment(requireEnrollment(await repository.findVisibleById(id, auth)));
    }

    function changeStatus(rawId, input) {
        const id = validateEnrollmentId(rawId);
        const { isActive } = validateEnrollmentInput(enrollmentSchemas.status, input);
        return departments.withTransaction(async session => {
            const current = requireEnrollment(await repository.findForUpdate(id, session));
            if (current.isActive === isActive) {
                return serializeEnrollment(current);
            }
            if (isActive) {
                await requireEligibleDependencies(current.studentId.toString(), current.subjectId.toString(), session);
            }
            return serializeEnrollment(requireEnrollment(await repository.updateStatus(id, isActive, session)));
        });
    }

    return Object.freeze({ create, list, get, changeStatus, deactivate: id => changeStatus(id, { isActive: false }) });
}
