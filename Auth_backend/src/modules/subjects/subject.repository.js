const SAFE_FIELDS = "_id name code description departmentId facultyId isActive createdAt updatedAt";

export function createSubjectRepository(Subject) {
    function create(fields, session) {
        return new Subject(fields).save({ session });
    }

    async function list({ page, limit, departmentId, facultyId, isActive, search }) {
        const filter = {
            ...(departmentId !== undefined && { departmentId }),
            ...(facultyId !== undefined && { facultyId }),
            ...(isActive !== undefined && { isActive })
        };
        if (search !== undefined) {
            const literal = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
            filter.$or = [{ name: literal }, { code: literal }];
        }
        const [subjects, total] = await Promise.all([
            Subject.find(filter).select(SAFE_FIELDS).sort({ _id: 1 })
                .skip((page - 1) * limit).limit(limit).lean().exec(),
            Subject.countDocuments(filter).exec()
        ]);
        return { subjects, total };
    }

    function findById(id, ownership = {}, session) {
        return Subject.findOne({ _id: id, ...ownership }).select(SAFE_FIELDS)
            .session(session).lean().exec();
    }

    function update(id, fields, session) {
        return Subject.findByIdAndUpdate(
            id, { $set: fields }, { session, runValidators: true, returnDocument: "after" }
        ).select(SAFE_FIELDS).lean().exec();
    }

    async function hasActiveForDepartment(departmentId, session) {
        return Boolean(await Subject.exists({ departmentId, isActive: true }).session(session).exec());
    }

    async function hasActiveForFaculty(facultyId, session) {
        return Boolean(await Subject.exists({ facultyId, isActive: true }).session(session).exec());
    }

    return Object.freeze({ create, list, findById, update, hasActiveForDepartment, hasActiveForFaculty });
}
