import mongoose from "mongoose";

const { Schema } = mongoose;
const enrollmentSchema = new Schema({
    studentId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    subjectId: { type: Schema.Types.ObjectId, ref: "Subject", required: true, immutable: true },
    isActive: { type: Boolean, required: true, default: true }
}, {
    collection: "enrollments",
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

enrollmentSchema.index({ studentId: 1, subjectId: 1 }, { unique: true, name: "unique_student_subject" });
enrollmentSchema.index({ studentId: 1, isActive: 1, _id: 1 });
enrollmentSchema.index({ subjectId: 1, isActive: 1, _id: 1 });
enrollmentSchema.index({ isActive: 1, _id: 1 });

export function createEnrollmentModel(connection) {
    return connection.models.Enrollment || connection.model("Enrollment", enrollmentSchema);
}
