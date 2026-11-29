import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createSubjectModel } from "../../src/models/subject.model.js";
import { createUserModel } from "../../src/models/user.model.js";
import { createSubjectRepository } from "../../src/modules/subjects/subject.repository.js";
import { createManagedUserRepository } from "../../src/modules/users/user.repository.js";

const id = "507f1f77bcf86cd799439011";
const facultyId = "507f1f77bcf86cd799439012";
const fields = { name: "  Data Structures ", code: " cs_101-A ", departmentId: id };

function setup(t) {
    const connection = mongoose.createConnection();
    t.after(() => connection.destroy());
    return connection;
}

test("subject model validates required fields, normalizes code and defaults faculty to null", async t => {
    const connection = setup(t);
    const Subject = createSubjectModel(connection);
    assert.equal(createSubjectModel(connection), Subject);
    assert.equal(Subject.collection.name, "subjects");
    assert.equal(Subject.schema.path("departmentId").options.immutable, true);
    const subject = new Subject({ ...fields, __v: 0 });
    await subject.validate();
    assert.equal(subject.name, "Data Structures");
    assert.equal(subject.code, "CS_101-A");
    assert.equal(subject.facultyId, null);
    assert.equal(subject.isActive, true);
    assert.equal(subject.toJSON().__v, undefined);
    assert.deepEqual(Object.keys(new Subject().validateSync().errors).sort(), ["code", "departmentId", "name"]);
    await assert.rejects(new Subject({ ...fields, code: "abß" }).validate(), { name: "ValidationError" });
    assert.throws(() => new Subject({ ...fields, extra: true }), { name: "StrictModeError" });
});

test("subject indexes enforce global code uniqueness and cover dependency scopes", t => {
    const Subject = createSubjectModel(setup(t));
    const indexes = Subject.schema.indexes();
    const [keys, options] = indexes.find(([, entry]) => entry.name === "unique_subject_code");
    assert.deepEqual(keys, { code: 1 });
    assert.equal(options.unique, true);
    assert.equal(options.partialFilterExpression, undefined);
    for (const key of ["departmentId", "facultyId"]) {
        assert.ok(indexes.some(([fields]) => fields[key] === 1 && fields.isActive === 1 && fields._id === 1));
    }
    assert.ok(indexes.some(([fields]) => Object.keys(fields).length === 2 && fields.isActive === 1));
});

test("subject list uses literal search, allowlisted scope, ordering and safe projection", async t => {
    const Subject = createSubjectModel(setup(t));
    const find = t.mock.method(Subject.collection, "find", () => ({ toArray: async () => [] }));
    const count = t.mock.method(Subject.collection, "countDocuments", async () => 0);
    await createSubjectRepository(Subject).list({
        page: 2, limit: 4, departmentId: id, facultyId, isActive: true, search: "CS.*"
    });
    const [filter, options] = find.mock.calls[0].arguments;
    assert.deepEqual(count.mock.calls[0].arguments[0], filter);
    assert.equal(filter.departmentId.toString(), id);
    assert.equal(filter.facultyId.toString(), facultyId);
    assert.equal(filter.isActive, true);
    assert.equal(filter.$or[0].name.test("Intro cs.* course"), true);
    assert.equal(filter.$or[1].code.test("CS101"), false);
    assert.deepEqual(options.sort, { _id: 1 });
    assert.equal(options.skip, 4);
    assert.equal(options.limit, 4);
    assert.equal(options.projection.__v, undefined);
    assert.equal(options.projection.facultyId, 1);
});

test("subject detail and dependency queries carry ownership and the supplied transaction session", async t => {
    const Subject = createSubjectModel(setup(t));
    const find = t.mock.method(Subject.collection, "findOne", async () => ({ _id: id }));
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    const subjects = createSubjectRepository(Subject);
    await subjects.findById(id, { facultyId, isActive: true });
    assert.equal(await subjects.hasActiveForFaculty(facultyId, session), true);
    assert.equal(await subjects.hasActiveForDepartment(id, session), true);
    const [[detail], [faculty, facultyOptions], [department, departmentOptions]] =
        find.mock.calls.map(call => call.arguments);
    assert.equal(detail._id.toString(), id);
    assert.equal(detail.facultyId.toString(), facultyId);
    assert.equal(detail.isActive, true);
    assert.equal(faculty.facultyId.toString(), facultyId);
    assert.equal(department.departmentId.toString(), id);
    assert.equal(faculty.isActive, true);
    assert.equal(department.isActive, true);
    assert.equal(facultyOptions.session, session);
    assert.equal(departmentOptions.session, session);
});

test("subject validation runs before atomic updates and faculty locks write the actual user record", async t => {
    const connection = setup(t);
    const Subject = createSubjectModel(connection);
    const User = createUserModel(connection);
    const subjectWrite = t.mock.method(Subject.collection, "findOneAndUpdate", async () => ({ _id: id }));
    const userWrite = t.mock.method(User.collection, "findOneAndUpdate", async () => ({ _id: facultyId }));
    const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017");
    const session = client.startSession();
    t.after(() => session.endSession());
    const subjects = createSubjectRepository(Subject);
    await assert.rejects(subjects.update(id, { code: "?" }, session), { name: "ValidationError" });
    assert.equal(subjectWrite.mock.callCount(), 0);
    await subjects.update(id, { isActive: false }, session);
    const [, subjectUpdate, subjectOptions] = subjectWrite.mock.calls[0].arguments;
    assert.equal(subjectUpdate.$set.isActive, false);
    assert.equal(subjectOptions.session, session);
    await createManagedUserRepository(User).lockForSubjectAssignment(facultyId, session);
    const [filter, update, options] = userWrite.mock.calls[0].arguments;
    assert.equal(filter._id.toString(), facultyId);
    assert.deepEqual(update, { $inc: { __v: 1 } });
    assert.equal(options.session, session);
    assert.deepEqual(Object.keys(options.projection).sort(), ["_id", "departmentId", "isActive", "role"]);
});
