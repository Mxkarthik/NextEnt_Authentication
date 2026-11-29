
import {
    ROLES
} from "../core/security/roles.js";


function normalizeIdentity(fullName, email) {

    if (
        typeof fullName !== "string" ||
        typeof email !== "string"
    ) {
        throw new Error(
            "Invalid administrator identity"
        );
    }

    const normalizedName = fullName.trim();

    const normalizedEmail =
        email.trim().toLowerCase();

    if (
        normalizedName.length < 2 ||
        normalizedName.length > 100 ||
        normalizedEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/
            .test(normalizedEmail)
    ) {
        throw new Error(
            "Invalid administrator identity"
        );
    }

    return {
        fullName: normalizedName,
        email: normalizedEmail
    };
}


function resolveExistingAccount(user) {

    if (
        user.role !== ROLES.ADMIN ||
        user.isActive !== true
    ) {

        throw new Error(
            "Existing account is not an active administrator"
        );
    }

    return {
        status: "ALREADY_EXISTS",
        userId: user._id.toString()
    };
}


export async function provisionAdmin({

    User,
    passwordService,
    fullName,
    email,
    password

}) {

    const identity = normalizeIdentity(
        fullName,
        email
    );

    passwordService.validatePassword(password);

    const existing = await User.findOne({
        email: identity.email
    });

    if (existing) {

        return resolveExistingAccount(
            existing
        );
    }

    const passwordHash =
        await passwordService.hashPassword(
            password
        );

    try {

        const user = await User.create({

            fullName: identity.fullName,
            email: identity.email,
            passwordHash,

            role: ROLES.ADMIN,

            departmentId: null,
            isActive: true,
            authVersion: 0
        });

        return {
            status: "CREATED",
            userId: user._id.toString()
        };

    } catch (error) {

        // Handle concurrent provisioning.

        if (error.code !== 11000) {
            throw error;
        }

        const concurrentUser =
            await User.findOne({
                email: identity.email
            });

        if (!concurrentUser) {
            throw error;
        }

        return resolveExistingAccount(
            concurrentUser
        );
    }
}
