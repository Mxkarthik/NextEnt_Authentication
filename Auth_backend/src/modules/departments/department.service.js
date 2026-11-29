import { AppError } from "../../core/errors/AppError.js";
import {
    validateDepartmentCreate,
    validateDepartmentId,
    validateDepartmentList,
    validateDepartmentUpdate
} from "./department.validation.js";

function serializeDepartment(department) {
    return {
        id: department._id.toString(),
        name: department.name,
        code: department.code,
        description: department.description,
        isActive: department.isActive,
        createdAt: department.createdAt,
        updatedAt: department.updatedAt
    };
}

function requireDepartment(department) {
    if (!department) {
        throw new AppError(404, "DEPARTMENT_NOT_FOUND", "Department not found");
    }
    return department;
}

async function writeDepartment(operation) {
    try {
        return await operation();
    } catch (error) {
        if (
            error.code === 11000 &&
            (error.keyPattern?.code === 1 || Object.hasOwn(error.keyValue ?? {}, "code"))
        ) {
            throw new AppError(409, "DEPARTMENT_CODE_CONFLICT", "Department code already exists");
        }
        throw error;
    }
}

export function createDepartmentService(repository, subjects) {
    async function create(input) {
        const fields = validateDepartmentCreate(input);
        const department = await writeDepartment(() =>
            repository.create({ ...fields, isActive: true })
        );
        return serializeDepartment(department);
    }

    async function list(input) {
        const query = validateDepartmentList(input);
        const { departments, total } = await repository.list(query);
        return {
            departments: departments.map(serializeDepartment),
            pagination: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit)
            }
        };
    }

    async function get(rawId) {
        const id = validateDepartmentId(rawId);
        return serializeDepartment(requireDepartment(await repository.findById(id)));
    }

    async function update(rawId, input) {
        const id = validateDepartmentId(rawId);
        const fields = validateDepartmentUpdate(input);
        if (fields.isActive === false) {
            return writeDepartment(() => repository.withTransaction(async session => {
                const current = requireDepartment(await repository.lockById(id, session));
                if (current.isActive === false && Object.keys(fields).length === 1) {
                    return serializeDepartment(current);
                }
                if (await repository.hasActiveMembers(id, session)) {
                    throw new AppError(409, "DEPARTMENT_IN_USE", "Department has active faculty or student accounts");
                }
                if (await subjects.hasActiveForDepartment(id, session)) {
                    throw new AppError(409, "DEPARTMENT_IN_USE", "Department has active subjects");
                }
                const updated = await repository.updateById(id, fields, session);
                return serializeDepartment(requireDepartment(updated));
            }));
        }

        const department = await writeDepartment(() => repository.updateById(id, fields));
        return serializeDepartment(requireDepartment(department));
    }

    function deactivate(id) {
        return update(id, { isActive: false });
    }

    return Object.freeze({ create, list, get, update, deactivate });
}
