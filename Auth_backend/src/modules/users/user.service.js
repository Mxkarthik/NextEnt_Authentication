import { AppError } from "../../core/errors/AppError.js";
import { ROLES } from "../../core/security/roles.js";
import { MANAGED_ROLES, userSchemas, validateUserId, validateUserInput } from "./user.validation.js";

function serializeUser(user) {
    return {
        id: user._id.toString(),
        fullName: user.fullName,
        email: user.email,
        role: user.role,
        departmentId: user.departmentId?.toString() ?? null,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
    };
}

function requireUser(user) {
    if (!user) {
        throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }
    return user;
}

export function createManagedUserService({ repository, departments, passwordService, subjects, enrollments }) {
    async function requireActiveDepartment(id, session) {
        const department = id && await departments.lockById(id, session);
        if (!department) {
            throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found");
        }
        if (department.isActive !== true) {
            throw new AppError(409, "DEPARTMENT_INACTIVE", "Department is inactive");
        }
    }

    async function write(operation) {
        try {
            return await departments.withTransaction(operation);
        } catch (error) {
            if (error.code === 11000 &&
                (error.keyPattern?.email === 1 || Object.hasOwn(error.keyValue ?? {}, "email"))) {
                throw new AppError(409, "USER_EMAIL_CONFLICT", "Email already exists");
            }
            throw error;
        }
    }

    async function create(input) {
        const { password, ...fields } = validateUserInput(userSchemas.create, input);
        const passwordHash = await passwordService.hashPassword(password);
        return write(async session => {
            await requireActiveDepartment(fields.departmentId, session);
            const user = await repository.create({
                ...fields, passwordHash, isActive: true, authVersion: 0
            }, session);
            return serializeUser(user);
        });
    }

    async function list(input) {
        const query = validateUserInput(userSchemas.list, input);
        const { users, total } = await repository.list(query);
        return {
            users: users.map(serializeUser),
            pagination: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit)
            }
        };
    }

    async function get(rawId) {
        const id = validateUserId(rawId);
        return serializeUser(requireUser(await repository.findById(id)));
    }

    function change(rawId, schema, input) {
        const id = validateUserId(rawId);
        const requested = validateUserInput(schema, input);

        return write(async session => {
            const user = requireUser(await repository.findForUpdate(id, session));
            if (!MANAGED_ROLES.includes(user.role)) {
                throw new AppError(403, "USER_PROTECTED", "This account cannot be modified");
            }

            const currentDepartment = user.departmentId?.toString();
            const changes = Object.fromEntries(Object.entries(requested).filter(([key, value]) =>
                value !== undefined &&
                value !== (key === "departmentId" ? currentDepartment : user[key])
            ));
            if (Object.keys(changes).length === 0) {
                return serializeUser(user);
            }

            if (user.role === ROLES.FACULTY &&
                (changes.role === ROLES.STUDENT || changes.departmentId || changes.isActive === false) &&
                await subjects.hasActiveForFaculty(id, session)) {
                throw new AppError(409, "FACULTY_HAS_ACTIVE_SUBJECTS", "Faculty account has active subject assignments");
            }
            if (user.role === ROLES.STUDENT &&
                (changes.role === ROLES.FACULTY || changes.departmentId || changes.isActive === false) &&
                await enrollments.hasActiveForStudent(id, session)) {
                throw new AppError(409, "STUDENT_HAS_ACTIVE_ENROLLMENTS", "Student account has active enrollments");
            }

            if (changes.departmentId || changes.role || changes.isActive === true) {
                await requireActiveDepartment(changes.departmentId ?? currentDepartment, session);
            }
            const invalidateSessions = Object.keys(changes).some(key => key !== "fullName");
            if (invalidateSessions && (!Number.isSafeInteger(user.authVersion) ||
                user.authVersion < 0 || user.authVersion === Number.MAX_SAFE_INTEGER)) {
                throw new AppError(409, "USER_STATE_CONFLICT", "Authentication version cannot be advanced");
            }

            const updated = await repository.update(id, changes, invalidateSessions, session);
            return serializeUser(requireUser(updated));
        });
    }

    return Object.freeze({
        create,
        list,
        get,
        updateProfile: (id, input) => change(id, userSchemas.profile, input),
        changeRole: (id, input) => change(id, userSchemas.role, input),
        changeStatus: (id, input) => change(id, userSchemas.status, input)
    });
}
