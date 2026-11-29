import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { ROLES } from "../../src/core/security/roles.js";
import { createAttendanceModel } from "../../src/models/attendance.model.js";
import { createEnrollmentModel } from "../../src/models/enrollment.model.js";
import { createSubjectModel } from "../../src/models/subject.model.js";
import { createAttendanceRepository } from "../../src/modules/attendance/attendance.repository.js";
import { collegeDateAt } from "../../src/modules/attendance/attendance.validation.js";
import { createEnrollmentRepository } from "../../src/modules/enrollments/enrollment.repository.js";

const id = n => n.toString(16).padStart(24, "0");
const studentId = id(1);
const subjectId = id(2);
const facultyId = id(3);
const record = {
    studentId, subjectId, enrollmentId: id(4), date: "2024-02-29",
    status: "PRESENT", markedBy: facultyId, updatedBy: facultyId
};

function setup(t) {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const Attendance = createAttendanceModel(connection);
    const Subject = createSubjectModel(connection);
    return { connection, Attendance, Subject, repository: createAttendanceRepository(Attendance, Subject) };
}

test("attendance schema validates calendar dates and reserves subject/student/date regardless of status", async t => {
    const { Attendance, connection } = setup(t);
    assert.equal(createAttendanceModel(connection), Attendance);
    assert.equal(Attendance.collection.name, "attendance");
    assert.equal(Attendance.schema.options.timestamps, true);
    const saved = new Attendance({ ...record, __v: 1 });
    await saved.validate();
    assert.equal(saved.toJSON().__v, undefined);
    for (const key of ["studentId", "subjectId", "enrollmentId", "date", "markedBy"]) {
        assert.equal(Attendance.schema.path(key).options.immutable, true);
    }
    for (const date of ["2023-02-29", "2026-04-31", "2026-00-01", "2026-1-01", "0000-01-01"]) {
        await assert.rejects(new Attendance({ ...record, date }).validate(), { name: "ValidationError" });
    }
    await assert.rejects(new Attendance({ ...record, status: "LATE" }).validate(), { name: "ValidationError" });
    await assert.rejects(new Attendance({ ...record, updatedBy: undefined }).validate(), { name: "ValidationError" });
    assert.throws(() => new Attendance({ ...record, external: true }), { name: "StrictModeError" });
    const [keys, options] = Attendance.schema.indexes().find(([, opts]) => opts.unique);
    assert.deepEqual(keys, { subjectId: 1, studentId: 1, date: 1 });
    assert.equal(options.partialFilterExpression, undefined);
});

test("the college date rolls over at midnight in Asia/Kolkata", () => {
    assert.equal(collegeDateAt(new Date("2026-11-28T18:29:59.999Z")), "2026-11-28");
    assert.equal(collegeDateAt(new Date("2026-11-28T18:30:00.000Z")), "2026-11-29");
});

test("faculty ownership applies before pagination and counting with inclusive date filters", async t => {
    const { Attendance, repository } = setup(t);
    const aggregate = t.mock.method(Attendance, "aggregate", () => ({
        exec: async () => [{ rows: [], count: [{ total: 7 }] }]
    }));
    const result = await repository.list({
        page: 2, limit: 3, subjectId, fromDate: "2026-11-01", toDate: "2026-11-29", status: "ABSENT"
    }, { role: ROLES.FACULTY, userId: facultyId });
    assert.deepEqual(result, { rows: [], total: 7 });
    const [match, lookup, ownership, facet] = aggregate.mock.calls[0].arguments[0];
    assert.equal(match.$match.subjectId.toString(), subjectId);
    assert.equal(match.$match.status, "ABSENT");
    assert.deepEqual(match.$match.date, { $gte: "2026-11-01", $lte: "2026-11-29" });
    assert.equal(lookup.$lookup.pipeline[0].$match.facultyId.toString(), facultyId);
    assert.equal(lookup.$lookup.pipeline[0].$match.isActive, true);
    assert.deepEqual(ownership.$match, { "ownedSubject.0": { $exists: true } });
    assert.deepEqual(facet.$facet.rows.slice(0, 3), [{ $sort: { date: -1, _id: 1 } }, { $skip: 3 }, { $limit: 3 }]);
    assert.equal(facet.$facet.rows[3].$project.__v, undefined);
});

test("student detail matches identity and attendance ID without current enrollment filters", async t => {
    const { Attendance, repository } = setup(t);
    const aggregate = t.mock.method(Attendance, "aggregate", () => ({ exec: async () => [] }));
    await repository.findVisibleById(id(8), { role: ROLES.STUDENT, userId: studentId });
    const pipeline = aggregate.mock.calls[0].arguments[0];
    assert.equal(pipeline.length, 2);
    assert.equal(pipeline[0].$match.studentId.toString(), studentId);
    assert.equal(pipeline[0].$match._id.toString(), id(8));
    await repository.findVisibleById(id(8), { role: ROLES.ADMIN });
    assert.deepEqual(Object.keys(aggregate.mock.calls[1].arguments[0][0].$match), ["_id"]);
});

test("correction and enrollment guard issue validated or shared writes in the supplied session", async t => {
    const { Attendance, Subject, connection, repository } = setup(t);
    const Enrollment = createEnrollmentModel(connection);
    const enrollmentRepo = createEnrollmentRepository(Enrollment, Subject);
    const correct = t.mock.method(Attendance.collection, "findOneAndUpdate", async () => record);
    const lock = t.mock.method(Enrollment.collection, "findOneAndUpdate", async () => ({ isActive: true }));
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    await assert.rejects(repository.correct(id(8), "LATE", facultyId, session), { name: "ValidationError" });
    assert.equal(correct.mock.callCount(), 0);
    await repository.correct(id(8), "ABSENT", facultyId, session);
    const [, update, options] = correct.mock.calls[0].arguments;
    assert.deepEqual(Object.keys(update.$set).sort(), ["status", "updatedAt", "updatedBy"]);
    assert.equal(update.$set.updatedBy.toString(), facultyId);
    assert.equal(options.session, session);
    await enrollmentRepo.lockByPair(studentId, subjectId, session);
    const [pair, write, lockOptions] = lock.mock.calls[0].arguments;
    assert.equal(pair.studentId.toString(), studentId);
    assert.equal(pair.subjectId.toString(), subjectId);
    assert.deepEqual(write, { $inc: { __v: 1 } });
    assert.equal(lockOptions.session, session);
});
