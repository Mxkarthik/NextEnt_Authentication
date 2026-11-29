import { Types } from "mongoose";
import { ROLES } from "../../core/security/roles.js";

const safeFields = "_id studentId subjectId enrollmentId date status markedBy updatedBy createdAt updatedAt";
const projection = Object.fromEntries(safeFields.split(" ").map(field => [field, 1]));

export function createAttendanceRepository(Attendance, Subject) {
    function create(fields, session) {
        return new Attendance(fields).save({ session });
    }

    function findForUpdate(id, session) {
        return Attendance.findById(id).select(safeFields).session(session).lean().exec();
    }

    function correct(id, status, updatedBy, session) {
        return Attendance.findByIdAndUpdate(id, { $set: { status, updatedBy } }, {
            session, runValidators: true, returnDocument: "after"
        }).select(safeFields).lean().exec();
    }

    function readStages(query, auth) {
        const studentId = auth.role === ROLES.STUDENT ? auth.userId : query.studentId;
        const { id, subjectId, status, date, fromDate, toDate } = query;
        const filter = {
            ...(id && { _id: new Types.ObjectId(id) }),
            ...(studentId && { studentId: new Types.ObjectId(studentId) }),
            ...(subjectId && { subjectId: new Types.ObjectId(subjectId) }),
            ...(status && { status })
        };
        if (date) {
            filter.date = date;
        } else if (fromDate || toDate) {
            filter.date = {
                ...(fromDate && { $gte: fromDate }),
                ...(toDate && { $lte: toDate })
            };
        }

        const stages = [{ $match: filter }];
        if (auth.role === ROLES.FACULTY) {
            stages.push({
                $lookup: {
                    from: Subject.collection.name,
                    localField: "subjectId",
                    foreignField: "_id",
                    pipeline: [
                        { $match: { facultyId: new Types.ObjectId(auth.userId), isActive: true } },
                        { $project: { _id: 1 } }
                    ],
                    as: "ownedSubject"
                }
            }, { $match: { "ownedSubject.0": { $exists: true } } });
        }
        return stages;
    }

    async function list(query, auth) {
        const { page, limit } = query;
        const [result] = await Attendance.aggregate([
            ...readStages(query, auth),
            {
                $facet: {
                    rows: [
                        { $sort: { date: -1, _id: 1 } },
                        { $skip: (page - 1) * limit },
                        { $limit: limit },
                        { $project: projection }
                    ],
                    count: [{ $count: "total" }]
                }
            }
        ]).exec();
        return { rows: result?.rows ?? [], total: result?.count[0]?.total ?? 0 };
    }

    async function findVisibleById(id, auth) {
        const [record] = await Attendance.aggregate([
            ...readStages({ id }, auth), { $project: projection }
        ]).exec();
        return record;
    }

    return Object.freeze({ create, list, findVisibleById, findForUpdate, correct });
}
