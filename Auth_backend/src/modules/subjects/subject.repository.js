export const SUBJECT_FIELDS = "_id name code description departmentId facultyId isActive createdAt updatedAt";

export function buildSubjectFilter({ departmentId, facultyId, isActive, search }) {
    const filter = {
        ...(departmentId !== undefined && { departmentId }),
        ...(facultyId !== undefined && { facultyId }),
        ...(isActive !== undefined && { isActive })
    };
    if (search !== undefined) {
        const literal = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ name: literal }, { code: literal }];
    }
    return filter;
}

export function createSubjectRepository(Subject) {
    function create(fields, session) {
        return new Subject(fields).save({ session });
    }

    async function list({ page, limit, ...filters }) {
        const filter = buildSubjectFilter(filters);
        const [subjects, total] = await Promise.all([
            Subject.find(filter).select(SUBJECT_FIELDS).sort({ _id: 1 })
                .skip((page - 1) * limit).limit(limit).lean().exec(),
            Subject.countDocuments(filter).exec()
        ]);
        return { subjects, total };
    }

    function findById(id, ownership = {}, session) {
        return Subject.findOne({ _id: id, ...ownership }).select(SUBJECT_FIELDS)
            .session(session).lean().exec();
    }

    function update(id, fields, session) {
        return Subject.findByIdAndUpdate(
            id, { $set: fields }, { session, runValidators: true, returnDocument: "after" }
        ).select(SUBJECT_FIELDS).lean().exec();
    }

    function lockById(id, session) {
        // Enrollment activation must conflict with subject deactivation.
        return Subject.findByIdAndUpdate(id, { $inc: { __v: 1 } }, {
            session, timestamps: false, returnDocument: "after"
        }).select("_id departmentId facultyId isActive").lean().exec();
    }

    async function hasActiveForDepartment(departmentId, session) {
        return Boolean(await Subject.exists({ departmentId, isActive: true }).session(session).exec());
    }

    async function hasActiveForFaculty(facultyId, session) {
        return Boolean(await Subject.exists({ facultyId, isActive: true }).session(session).exec());
    }

    return Object.freeze({ create, list, findById, update, lockById, hasActiveForDepartment, hasActiveForFaculty });
}
