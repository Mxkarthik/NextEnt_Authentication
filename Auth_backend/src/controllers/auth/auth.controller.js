
export function createAuthController(authService) {

    async function login(req, res, next) {

        try {

            const result =
                await authService.login(req.body);

            return res.status(200).json({

                success: true,

                data: result,

                requestId: req.id
            });

        } catch (error) {

            next(error);
        }
    }

    async function logout(req,res)
    {
        await authService.logout(req.auth);
        return res.status(200).json({
            success : true,
            data : {
                message : "Logged out successfully"
            },
            requestId: req.id
        });
    }
    function me(req, res) {
        return res.status(200).json({
            success: true,
            data: { user: res.locals.authenticatedUser },
            requestId: req.id
        });
    }

    async function changePassword(req,res)
    {
        try {
            await authService.changePassword(req.auth,req.body);
            return res.status(200).json({
                success : true,
                data : {
                        message: "Password Changed Successfully. Please log in again "
                },
                requestId: req.id
        });
        }
        catch (error)
        {
            console.error(error.name, error.stack?.split("\n").slice(1, 5).join("\n"));
            throw error;
        }
    }

    return Object.freeze({

        login,
        me,
        logout,
        changePassword
    });
}
