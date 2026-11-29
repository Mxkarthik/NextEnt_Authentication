import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { ROLES } from "../../src/core/security/roles.js";
import { createEnrollmentModel } from "../../src/models/enrollment.model.js";
import { createSubjectModel } from "../../src/models/subject.model.js";
import { createUserModel } from "../../src/models/user.model.js";
import { createEnrollmentRepository } from "../../src/modules/enrollments/enrollment.repository.js";
import { createSubjectRepository } from "../../src/modules/subjects/subject.repository.js";

const id = number => number.toString(16).padStart(24, "0");
const studentId = id(1);
const subjectId = id(2);
const facultyId = id(3);

function setup(t) {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    const Enrollment = createEnrollmentModel(connection);
    const Subject = createSubjectModel(connection);
    return {
        connection, Enrollment, Subject,
        repository: createEnrollmentRepository(Enrollment, Subject, createUserModel(connection))
    };
}

test("Enrollment requires immutable references and reserves active and inactive pairs", async t => {
    const { connection, Enrollment } = setup(t);
    assert.equal(createEnrollmentModel(connection), Enrollment);
    assert.equal(Enrollment.collection.name, "enrollments");
    const enrollment = new Enrollment({ studentId, subjectId, __v: 1 });
    await enrollment.validate();
    assert.equal(enrollment.isActive, true);
    assert.equal(enrollment.toJSON().__v, undefined);
    await assert.rejects(new Enrollment().validate(), error =>
        Boolean(error.errors.studentId && error.errors.subjectId)
    );
    assert.equal(Enrollment.schema.path("studentId").options.immutable, true);
    assert.equal(Enrollment.schema.path("subjectId").options.immutable, true);
    assert.throws(() => new Enrollment({ arbitrary: true }), { name: "StrictModeError" });
    const [keys, options] = Enrollment.schema.indexes().find(([, value]) => value.unique);
    assert.deepEqual(keys, { studentId: 1, subjectId: 1 });
    assert.equal(options.partialFilterExpression, undefined);
    assert.equal(Enrollment.schema.options.timestamps, true);
});

test("enrollment reads join current active subject assignment and force the student scope", async t => {
    const { Enrollment, repository } = setup(t);
    const aggregate = t.mock.method(Enrollment, "aggregate", () => ({
        exec: async () => [{ rows: [], count: [] }]
    }));
    const query = { page: 2, limit: 3, studentId, subjectId };
    assert.deepEqual(await repository.list(query, { role: ROLES.FACULTY, userId: facultyId }), { rows: [], total: 0 });
    const [firstMatch, subjectLookup, requireSubject, facet] = aggregate.mock.calls[0].arguments[0];
    assert.equal(firstMatch.$match.isActive, true);
    assert.equal(firstMatch.$match.subjectId.toString(), subjectId);
    assert.equal(subjectLookup.$lookup.pipeline[0].$match.facultyId.toString(), facultyId);
    assert.equal(subjectLookup.$lookup.pipeline[0].$match.isActive, true);
    assert.deepEqual(requireSubject.$match, { "accessibleSubject.0": { $exists: true } });
    assert.deepEqual(facet.$facet.rows.slice(0, 3), [{ $sort: { _id: 1 } }, { $skip: 3 }, { $limit: 3 }]);
    await repository.list({ ...query, studentId: id(4) }, { role: ROLES.STUDENT, userId: studentId });
    assert.equal(aggregate.mock.calls[1].arguments[0][0].$match.studentId.toString(), studentId);
    await repository.findVisibleById(id(5), { role: ROLES.ADMIN });
    assert.equal(aggregate.mock.calls[2].arguments[0].length, 2);
});

test("student subject reads require current active enrollment and preserve safe filters", async t => {
    const { Enrollment, repository } = setup(t);
    const aggregate = t.mock.method(Enrollment, "aggregate", () => ({ exec: async () => [] }));
    assert.deepEqual(await repository.listStudentSubjects(studentId, {
        page: 1, limit: 20, facultyId, search: "DS.*"
    }), { subjects: [], total: 0 });
    const [match, lookup] = aggregate.mock.calls[0].arguments[0];
    assert.equal(match.$match.studentId.toString(), studentId);
    assert.equal(match.$match.isActive, true);
    const filter = lookup.$lookup.pipeline[0].$match;
    assert.equal(filter.facultyId.toString(), facultyId);
    assert.equal(filter.isActive, true);
    assert.equal(filter.$or[1].code.test("DS-A"), false);
    assert.equal(filter.$or[1].code.test("DS.*"), true);
    await repository.findStudentSubject(studentId, subjectId);
    assert.equal(aggregate.mock.calls[1].arguments[0][0].$match.subjectId.toString(), subjectId);
});

test("roster query enforces faculty ownership, active student role and safe projection in one operation", async t => {
    const { Subject, repository } = setup(t);
    const aggregate = t.mock.method(Subject, "aggregate", () => ({
        exec: async () => [{ roster: [{ rows: [], count: [] }] }]
    }));
    assert.deepEqual(await repository.listRoster(subjectId, { facultyId }, { page: 1, limit: 20 }), {
        rows: [], total: 0
    });
    const [match, , lookup] = aggregate.mock.calls[0].arguments[0];
    assert.equal(match.$match.facultyId.toString(), facultyId);
    assert.equal(match.$match.isActive, true);
    const [activeEnrollment, joinUser] = lookup.$lookup.pipeline;
    assert.deepEqual(activeEnrollment.$match, { isActive: true });
    assert.deepEqual(joinUser.$lookup.pipeline[0].$match, { isActive: true, role: ROLES.STUDENT });
    assert.deepEqual(Object.keys(joinUser.$lookup.pipeline[1].$project),
        ["_id", "fullName", "email", "role", "departmentId"]);
});

test("dependency queries and the subject guard issue session-bound MongoDB operations", async t => {
    const { Enrollment, Subject, repository } = setup(t);
    const find = t.mock.method(Enrollment.collection, "findOne", async () => ({ _id: id(5) }));
    const write = t.mock.method(Subject.collection, "findOneAndUpdate", async () => ({ _id: subjectId }));
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    assert.equal(await repository.hasActiveForStudent(studentId, session), true);
    assert.equal(await repository.hasActiveForSubject(subjectId, session), true);
    for (const call of find.mock.calls) {
        assert.equal(call.arguments[0].isActive, true);
        assert.equal(call.arguments[1].session, session);
    }
    await createSubjectRepository(Subject).lockById(subjectId, session);
    const [filter, operation, options] = write.mock.calls[0].arguments;
    assert.equal(filter._id.toString(), subjectId);
    assert.deepEqual(operation, { $inc: { __v: 1 } });
    assert.equal(options.session, session);
});
