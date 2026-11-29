import { MANAGED_ROLES } from "./user.validation.js";

const SAFE_FIELDS = "_id fullName email role departmentId isActive createdAt updatedAt";

export function createManagedUserRepository(User) {
    async function create(fields, session) {
        const user = new User(fields);
        return user.save({ session });
    }

    async function list({ page, limit, role, departmentId, isActive, search }) {
        const filter = {};
        if (role !== undefined) {
            filter.role = role;
        }
        if (departmentId !== undefined) {
            filter.departmentId = departmentId;
        }
        if (isActive !== undefined) {
            filter.isActive = isActive;
        }
        if (search !== undefined) {
            const literal = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            filter.$or = [{ fullName: literal }, { email: literal }];
        }

        const [users, total] = await Promise.all([
            User.find(filter).select(SAFE_FIELDS).sort({ _id: 1 })
                .skip((page - 1) * limit).limit(limit).lean().exec(),
            User.countDocuments(filter).exec()
        ]);
        return { users, total };
    }

    function findById(id) {
        return User.findById(id).select(SAFE_FIELDS).lean().exec();
    }

    function findForUpdate(id, session) {
        return User.findById(id).select(SAFE_FIELDS + " authVersion")
            .session(session).lean().exec();
    }

    function lockById(id, session) {
        // Assignment and enrollment writes conflict with account role, department and status changes.
        return User.findByIdAndUpdate(id, { $inc: { __v: 1 } }, {
            session, timestamps: false, returnDocument: "after"
        }).select("_id role departmentId isActive authVersion").lean().exec();
    }

    function update(id, fields, invalidateSessions, session) {
        const changes = { $set: fields };
        if (invalidateSessions) {
            changes.$inc = { authVersion: 1 };
        }
        return User.findOneAndUpdate(
            { _id: id, role: { $in: MANAGED_ROLES } },
            changes,
            { session, runValidators: true, returnDocument: "after" }
        ).select(SAFE_FIELDS).lean().exec();
    }

    return Object.freeze({ create, list, findById, findForUpdate, lockById, update });
}
