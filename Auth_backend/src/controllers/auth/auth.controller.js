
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


    function me(req, res) {
        return res.status(200).json({
            success: true,
            data: { user: res.locals.authenticatedUser },
            requestId: req.id
        });
    }

    return Object.freeze({

        login,
        me
    });
}
