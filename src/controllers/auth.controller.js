/**
 * Auth controller.
 * Thin layer: parse input, call service, send response.
 */

function authController(authService) {
  return {
    async register(req, res, next) {
      try {
        const result = await authService.register(req.body);
        res.status(201).json(result);
      } catch (err) {
        next(err);
      }
    },

    async login(req, res, next) {
      try {
        const result = await authService.login(req.body);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async refreshToken(req, res, next) {
      try {
        const result = await authService.refreshToken({
          refreshToken: req.body.refreshToken,
        });
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async logout(req, res, next) {
      try {
        const result = await authService.logout(req.user.id);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async forgotPassword(req, res, next) {
      try {
        const result = await authService.forgotPassword(req.body);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async resetPassword(req, res, next) {
      try {
        const result = await authService.resetPassword(req.body);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },

    async getMe(req, res, next) {
      try {
        const result = await authService.getMe(req.user.id);
        res.status(200).json(result);
      } catch (err) {
        next(err);
      }
    },
  };
}

module.exports = authController;
