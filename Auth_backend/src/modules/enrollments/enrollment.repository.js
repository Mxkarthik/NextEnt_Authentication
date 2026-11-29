import { Types } from "mongoose";
import { ROLES } from "../../core/security/roles.js";
import { buildSubjectFilter, SUBJECT_FIELDS } from "../subjects/subject.repository.js";

const enrollmentFields = "_id studentId subjectId isActive createdAt updatedAt";
const studentFields = "_id fullName email role departmentId";

function project(fields) {
    return Object.fromEntries(fields.split(" ").map(field => [field, 1]));
}

function paginate(page, limit, fields) {
    return {
        $facet: {
            rows: [
                { $sort: { _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
                { $project: project(fields) }
            ],
            count: [{ $count: "total" }]
        }
    };
}

function unpack(page) {
    return { rows: page?.rows ?? [], total: page?.count[0]?.total ?? 0 };
}

export function createEnrollmentRepository(Enrollment, Subject, User) {
    function create(fields, session) {
        return new Enrollment(fields).save({ session });
    }

    function findForUpdate(id, session) {
        return Enrollment.findById(id).select(enrollmentFields).session(session).lean().exec();
    }

    function updateStatus(id, isActive, session) {
        return Enrollment.findByIdAndUpdate(id, { $set: { isActive } }, {
            session, runValidators: true, returnDocument: "after"
        }).select(enrollmentFields).lean().exec();
    }

    function lockByPair(studentId, subjectId, session) {
        // Attendance and enrollment status changes must write the same enrollment.
        return Enrollment.findOneAndUpdate({ studentId, subjectId }, { $inc: { __v: 1 } }, {
            session, timestamps: false, returnDocument: "after"
        }).select("_id isActive").lean().exec();
    }

    async function hasPair({ studentId, subjectId }, session) {
        return Boolean(await Enrollment.exists({ studentId, subjectId }).session(session).exec());
    }

    async function hasActiveForStudent(studentId, session) {
        return Boolean(await Enrollment.exists({ studentId, isActive: true }).session(session).exec());
    }

    async function hasActiveForSubject(subjectId, session) {
        return Boolean(await Enrollment.exists({ subjectId, isActive: true }).session(session).exec());
    }

    function enrollmentReadStages(filter, auth) {
        const stages = [{ $match: filter }];
        if (auth.role !== ROLES.ADMIN) {
            const subjectScope = { isActive: true };
            if (auth.role === ROLES.FACULTY) {
                subjectScope.facultyId = new Types.ObjectId(auth.userId);
            }
            stages.push({
                $lookup: {
                    from: Subject.collection.name,
                    localField: "subjectId",
                    foreignField: "_id",
                    pipeline: [{ $match: subjectScope }, { $project: { _id: 1 } }],
                    as: "accessibleSubject"
                }
            }, { $match: { "accessibleSubject.0": { $exists: true } } });
        }
        return stages;
    }

    function enrollmentFilter({ studentId, subjectId, isActive }, auth) {
        const owner = auth.role === ROLES.STUDENT ? auth.userId : studentId;
        return {
            ...(owner !== undefined && { studentId: new Types.ObjectId(owner) }),
            ...(subjectId !== undefined && { subjectId: new Types.ObjectId(subjectId) }),
            ...(isActive !== undefined && { isActive }),
            ...(auth.role !== ROLES.ADMIN && { isActive: true })
        };
    }

    async function list(query, auth) {
        const filter = enrollmentFilter(query, auth);
        const [page] = await Enrollment.aggregate([
            ...enrollmentReadStages(filter, auth),
            paginate(query.page, query.limit, enrollmentFields)
        ]).exec();
        return unpack(page);
    }

    async function findVisibleById(id, auth) {
        const filter = { ...enrollmentFilter({}, auth), _id: new Types.ObjectId(id) };
        const [enrollment] = await Enrollment.aggregate([
            ...enrollmentReadStages(filter, auth),
            { $project: project(enrollmentFields) }
        ]).exec();
        return enrollment;
    }

    function enrolledSubjectStages(studentId, subjectFilter, subjectId) {
        return [
            { $match: {
                studentId: new Types.ObjectId(studentId),
                isActive: true,
                ...(subjectId && { subjectId: new Types.ObjectId(subjectId) })
            } },
            {
                $lookup: {
                    from: Subject.collection.name,
                    localField: "subjectId",
                    foreignField: "_id",
                    pipeline: [{ $match: { ...subjectFilter, isActive: true } }, { $project: project(SUBJECT_FIELDS) }],
                    as: "subject"
                }
            },
            { $unwind: "$subject" },
            { $replaceWith: "$subject" }
        ];
    }

    async function listStudentSubjects(studentId, query) {
        const filter = buildSubjectFilter(query);
        for (const field of ["departmentId", "facultyId"]) {
            if (filter[field] !== undefined) {
                filter[field] = new Types.ObjectId(filter[field]);
            }
        }
        const [page] = await Enrollment.aggregate([
            ...enrolledSubjectStages(studentId, filter),
            paginate(query.page, query.limit, SUBJECT_FIELDS)
        ]).exec();
        const { rows, total } = unpack(page);
        return { subjects: rows, total };
    }

    async function findStudentSubject(studentId, subjectId) {
        const [subject] = await Enrollment.aggregate(enrolledSubjectStages(studentId, {}, subjectId)).exec();
        return subject;
    }

    async function listRoster(subjectId, scope, { page, limit }) {
        const [subject] = await Subject.aggregate([
            { $match: {
                _id: new Types.ObjectId(subjectId),
                ...(scope.facultyId && { facultyId: new Types.ObjectId(scope.facultyId), isActive: true })
            } },
            { $project: { _id: 1 } },
            {
                $lookup: {
                    from: Enrollment.collection.name,
                    localField: "_id",
                    foreignField: "subjectId",
                    pipeline: [
                        { $match: { isActive: true } },
                        {
                            $lookup: {
                                from: User.collection.name,
                                localField: "studentId",
                                foreignField: "_id",
                                pipeline: [
                                    { $match: { isActive: true, role: ROLES.STUDENT } },
                                    { $project: project(studentFields) }
                                ],
                                as: "student"
                            }
                        },
                        { $unwind: "$student" },
                        { $replaceWith: "$student" },
                        paginate(page, limit, studentFields)
                    ],
                    as: "roster"
                }
            }
        ]).exec();
        return subject ? unpack(subject.roster[0]) : null;
    }

    return Object.freeze({
        create, findForUpdate, updateStatus, lockByPair, hasPair, hasActiveForStudent, hasActiveForSubject,
        list, findVisibleById, listStudentSubjects, findStudentSubject, listRoster
    });
}
