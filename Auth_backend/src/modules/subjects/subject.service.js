import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { enrollmentSchemas, validateEnrollmentInput } from "../enrollments/enrollment.validation.js";
import { subjectSchemas, validateSubjectId, validateSubjectInput } from "./subject.validation.js";

function requireSubject(subject) {
    if (!subject) {
        throw new AppError(404, "SUBJECT_NOT_FOUND", "Subject not found");
    }
    return subject;
}

function serializeSubject(subject) {
    return {
        id: subject._id.toString(),
        name: subject.name,
        code: subject.code,
        description: subject.description,
        departmentId: subject.departmentId.toString(),
        facultyId: subject.facultyId?.toString() ?? null,
        isActive: subject.isActive,
        createdAt: subject.createdAt,
        updatedAt: subject.updatedAt
    };
}

function readScope(auth) {
    if (auth?.role === ROLES.ADMIN) {
        return {};
    }
    if (auth?.role === ROLES.FACULTY && auth.userId) {
        return { facultyId: auth.userId, isActive: true };
    }
    throw new AppError(403, "FORBIDDEN", "Insufficient permissions");
}

export function createSubjectService({ repository, departments, users, enrollments }) {
    async function requireDependencies(departmentId, facultyId, session) {
        const department = await departments.lockById(departmentId, session);
        if (!department) {
            throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found");
        }
        if (department.isActive !== true) {
            throw new AppError(409, "DEPARTMENT_INACTIVE", "Department is inactive");
        }
        if (facultyId === null) {
            return;
        }
        const faculty = await users.lockById(facultyId, session);
        if (!faculty) {
            throw new AppError(404, "FACULTY_NOT_FOUND", "Faculty account not found");
        }
        if (faculty.role !== ROLES.FACULTY || faculty.isActive !== true ||
            faculty.departmentId?.toString() !== departmentId) {
            throw new AppError(409, "FACULTY_INELIGIBLE", "An active faculty account in this department is required");
        }
    }

    async function write(operation) {
        try {
            return await departments.withTransaction(operation);
        } catch (error) {
            if (error.code === 11000 &&
                (error.keyPattern?.code === 1 || Object.hasOwn(error.keyValue ?? {}, "code"))) {
                throw new AppError(409, "SUBJECT_CODE_CONFLICT", "Subject code already exists");
            }
            throw error;
        }
    }

    async function create(input) {
        const fields = validateSubjectInput(subjectSchemas.create, input);
        return write(async session => {
            await requireDependencies(fields.departmentId, fields.facultyId, session);
            return serializeSubject(await repository.create({ ...fields, isActive: true }, session));
        });
    }

    async function list(input, auth) {
        const query = validateSubjectInput(subjectSchemas.list, input);
        if (auth.role !== ROLES.ADMIN && (
            (auth.role === ROLES.FACULTY && query.facultyId !== undefined && query.facultyId !== auth.userId) ||
            (query.departmentId !== undefined && query.departmentId !== auth.departmentId) ||
            query.isActive === false
        )) {
            throw new AppError(403, "SUBJECT_FILTER_FORBIDDEN", "Filters conflict with subject access");
        }
        const { subjects, total } = auth.role === ROLES.STUDENT
            ? await enrollments.listStudentSubjects(auth.userId, query)
            : await repository.list({ ...query, ...readScope(auth) });
        return {
            subjects: subjects.map(serializeSubject),
            pagination: {
                page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit)
            }
        };
    }

    async function get(rawId, auth) {
        const id = validateSubjectId(rawId);
        const subject = auth.role === ROLES.STUDENT
            ? await enrollments.findStudentSubject(auth.userId, id)
            : await repository.findById(id, readScope(auth));
        return serializeSubject(requireSubject(subject));
    }

    async function listStudents(rawId, input, auth) {
        const id = validateSubjectId(rawId);
        const { page, limit } = validateEnrollmentInput(enrollmentSchemas.roster, input);
        const { rows, total } = requireSubject(await enrollments.listRoster(id, readScope(auth), { page, limit }));
        return {
            students: rows.map(student => ({
                id: student._id.toString(),
                fullName: student.fullName,
                email: student.email,
                role: student.role,
                departmentId: student.departmentId?.toString() ?? null
            })),
            pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
        };
    }

    function update(rawId, input) {
        const id = validateSubjectId(rawId);
        const requested = validateSubjectInput(subjectSchemas.update, input);
        return write(async session => {
            const current = requireSubject(await repository.findById(id, {}, session));
            const changes = Object.fromEntries(Object.entries(requested).filter(([key, value]) =>
                value !== undefined && value !== current[key]
            ));
            if (Object.keys(changes).length === 0) {
                return serializeSubject(current);
            }
            if (changes.isActive === true) {
                await requireDependencies(
                    current.departmentId.toString(), current.facultyId?.toString() ?? null, session
                );
            }
            if (changes.isActive === false && await enrollments.hasActiveForSubject(id, session)) {
                throw new AppError(409, "SUBJECT_HAS_ACTIVE_ENROLLMENTS", "Subject has active enrollments");
            }
            return serializeSubject(requireSubject(await repository.update(id, changes, session)));
        });
    }

    function assignFaculty(rawId, input) {
        const id = validateSubjectId(rawId);
        const { facultyId } = validateSubjectInput(subjectSchemas.faculty, input);
        return write(async session => {
            const current = requireSubject(await repository.findById(id, {}, session));
            if (facultyId !== null) {
                if (current.isActive !== true) {
                    throw new AppError(409, "SUBJECT_INACTIVE", "Subject is inactive");
                }
                await requireDependencies(current.departmentId.toString(), facultyId, session);
            }
            if (facultyId === (current.facultyId?.toString() ?? null)) {
                return serializeSubject(current);
            }
            return serializeSubject(requireSubject(await repository.update(id, { facultyId }, session)));
        });
    }

    return Object.freeze({
        create, list, get, listStudents, update, assignFaculty,
        deactivate: id => update(id, { isActive: false })
    });
}
