
import { ROLES } from "../../core/security/roles.js";

export function createUserRepository(User) {

    async function findForLogin(email) {

        return User.findOne({ email })

            .select(
                "_id fullName email role departmentId " +
                "isActive authVersion +passwordHash"
            )

            .lean()

            .exec();
    }


    async function findForAuthentication(userId) {
        return User.findById(userId)
            .select("_id fullName email role departmentId isActive authVersion")
            .lean()
            .exec();
    }

    async function findForPasswordChange(userId) {
    return User.findById(userId)
        .select("_id role isActive authVersion +passwordHash")
        .lean()
        .exec();
}

    async function updatePassword(userId , authVersion , newHash)
    {
        return User.updateOne(
            {
                _id : userId,
                role : ROLES.ADMIN,
                isActive : true,
                authVersion: authVersion
            },  
            {
                $set :
                {
                    passwordHash: newHash
                },
                $inc:
                {
                    authVersion : 1
                }
            },
            {
                runValidators : true
            }

        ).exec();
    }

    return Object.freeze({

        findForLogin,
        findForAuthentication,
        findForPasswordChange,
        updatePassword
    });
}
