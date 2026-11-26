
const express = require("express");

const {
  getProfile,
  getAllUsers,
  updateUserStatus,
} = require("../controllers/userController");

const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

// Any authenticated user
router.get("/me", protect, getProfile);

// Admin-only
router.get("/", protect, authorize("admin"), getAllUsers);

router.patch(
  "/:id/status",
  protect,
  authorize("admin"),
  updateUserStatus
);

module.exports = router;
