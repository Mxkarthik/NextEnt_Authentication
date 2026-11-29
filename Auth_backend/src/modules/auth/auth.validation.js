
import { z } from "zod";

import {
    AppError
} from "../../core/errors/AppError.js";


export const emailSchema = z.string()
    .trim()
    .toLowerCase()
    .max(254)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);

const loginSchema = z.object({

    email: emailSchema,

    password: z.string()

        .min(1)

        .max(72)

        .refine(password =>

            password.isWellFormed() &&

            !password.includes("\0") &&

            Buffer.byteLength(password, "utf8") <= 72
        )

}).strict();


export function validateLogin(input) {

    const result = loginSchema.safeParse(input);

    if (!result.success) {

        throw new AppError(

            400,

            "INVALID_LOGIN_INPUT",

            "Invalid login request"
        );
    }

    return result.data;
}
