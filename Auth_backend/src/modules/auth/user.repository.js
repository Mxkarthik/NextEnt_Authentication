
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


    return Object.freeze({

        findForLogin
    });
}
