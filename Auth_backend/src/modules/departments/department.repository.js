import { ROLES } from "../../core/security/roles.js";

const SAFE_FIELDS = "_id name code description isActive createdAt updatedAt";

export function createDepartmentRepository(Department, User) {
    async function create(fields) {
        return Department.create(fields);
    }

    async function list({ page, limit, isActive }) {
        const filter = isActive === undefined ? {} : { isActive };
        const [departments, total] = await Promise.all([
            Department.find(filter)
                .select(SAFE_FIELDS)
                .sort({ _id: 1 })
                .skip((page - 1) * limit)
                .limit(limit)
                .lean()
                .exec(),
            Department.countDocuments(filter).exec()
        ]);
        return { departments, total };
    }

    async function findById(id) {
        return Department.findById(id).select(SAFE_FIELDS).lean().exec();
    }

    async function updateById(id, fields) {
        return Department.findByIdAndUpdate(
            id,
            { $set: fields },
            { returnDocument: "after", runValidators: true }
        ).select(SAFE_FIELDS).lean().exec();
    }

    async function hasActiveMembers(id) {
        const user = await User.exists({
            departmentId: id,
            isActive: true,
            role: { $in: [ROLES.FACULTY, ROLES.STUDENT] }
        }).exec();
        return user !== null;
    }

    return Object.freeze({ create, list, findById, updateById, hasActiveMembers });
}
