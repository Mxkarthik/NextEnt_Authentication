import mongoose from "mongoose";

const { Schema } = mongoose;

const subjectSchema = new Schema({
    name: {
        type: String, required: true, trim: true, minlength: 2, maxlength: 100
    },
    code: {
        type: String, required: true, trim: true, minlength: 2, maxlength: 20,
        set: value => typeof value === "string"
            ? value.replace(/[a-z]/g, letter => letter.toUpperCase())
            : value,
        match: /^[A-Z0-9_-]+$/
    },
    description: { type: String, trim: true, maxlength: 500 },
    departmentId: {
        type: Schema.Types.ObjectId, ref: "Department", required: true, immutable: true
    },
    facultyId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    isActive: { type: Boolean, required: true, default: true }
}, {
    collection: "subjects",
    timestamps: true,
    autoCreate: false,
    strict: "throw",
    bufferCommands: false,
    optimisticConcurrency: true,
    toJSON: {
        transform(doc, ret) {
            delete ret.__v;
            return ret;
        }
    }
});

subjectSchema.index({ code: 1 }, { unique: true, name: "unique_subject_code" });
subjectSchema.index({ departmentId: 1, isActive: 1, _id: 1 });
subjectSchema.index({ facultyId: 1, isActive: 1, _id: 1 });
subjectSchema.index({ isActive: 1, _id: 1 });

export function createSubjectModel(connection) {
    return connection.models.Subject || connection.model("Subject", subjectSchema);
}
