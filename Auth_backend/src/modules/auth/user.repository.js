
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

    return Object.freeze({

        findForLogin,
        findForAuthentication
    });
}
