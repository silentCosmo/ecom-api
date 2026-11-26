
const express = require("express");

const {
  placeOrder,
  getMyOrders,
  getMyOrderById,
  getAllOrders,
  updateOrderStatus,
} = require("../controllers/orderController");

const { protect, authorize } = require("../middleware/authMiddleware");

const router = express.Router();

// Customer
router.post("/", protect, placeOrder);
router.get("/my-orders", protect, getMyOrders);
router.get("/my-orders/:id", protect, getMyOrderById);

// Admin
router.get("/", protect, authorize("admin"), getAllOrders);
router.patch(
  "/:id/status",
  protect,
  authorize("admin"),
  updateOrderStatus
);

module.exports = router;