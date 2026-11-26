
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Product = require("../models/Product");

// Customer: Place an order
const placeOrder = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Order must contain at least one item",
      });
    }

    // Validate and combine duplicate product entries
    const quantities = new Map();

    for (const item of items) {
      if (
        !item.product ||
        !mongoose.isValidObjectId(item.product) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1
      ) {
        return res.status(400).json({
          success: false,
          message: "Each item needs a valid product ID and positive integer quantity",
        });
      }

      const productId = item.product.toString();

      quantities.set(
        productId,
        (quantities.get(productId) || 0) + item.quantity
      );
    }

    let createdOrder;

    await session.withTransaction(async () => {
      const orderItems = [];
      let totalAmount = 0;

      for (const [productId, quantity] of quantities) {
        const product = await Product.findById(productId).session(session);

        if (!product || product.status !== "active") {
          throw new Error("One or more products are unavailable");
        }

        if (product.stock < quantity) {
          throw new Error(`Insufficient stock for ${product.name}`);
        }

        const unitPrice =
          product.salePrice !== null &&
          product.salePrice < product.price
            ? product.salePrice
            : product.price;

        const subtotal = unitPrice * quantity;

        // Atomically deduct stock only if sufficient stock remains
        const stockUpdate = await Product.updateOne(
          {
            _id: product._id,
            stock: { $gte: quantity },
          },
          {
            $inc: { stock: -quantity },
          },
          { session }
        );

        if (stockUpdate.modifiedCount !== 1) {
          throw new Error(`Insufficient stock for ${product.name}`);
        }

        orderItems.push({
          product: product._id,
          name: product.name,
          sku: product.sku,
          quantity,
          unitPrice,
          subtotal,
        });

        totalAmount += subtotal;
      }

      const orders = await Order.create(
        [
          {
            user: req.user._id,
            items: orderItems,
            totalAmount,
          },
        ],
        { session }
      );

      createdOrder = orders[0];
    });

    const populatedOrder = await Order.findById(createdOrder._id)
      .populate("user", "name email")
      .populate("items.product", "name sku");

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      order: populatedOrder,
    });
  } catch (error) {
    if (error.message.startsWith("Insufficient stock") ||
        error.message === "One or more products are unavailable") {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  } finally {
    await session.endSession();
  }
};



const getMyOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({ user: req.user._id })
      .populate("items.product", "name sku")
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: orders.length,
      orders,
    });
  } catch (error) {
    next(error);
  }
};

// Get a single order belonging to the logged-in user
const getMyOrderById = async (req, res, next) => {
  try {
    const order = await Order.findOne({
      _id: req.params.id,
      user: req.user._id,
    }).populate("items.product", "name sku");

    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    res.status(200).json({
      success: true,
      order,
    });
  } catch (error) {
    next(error);
  }
};



const getAllOrders = async (req, res, next) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;

    const filter = {};

    if (status) {
      const allowedStatuses = [
        "Pending",
        "Confirmed",
        "Processing",
        "Shipped",
        "Delivered",
        "Cancelled",
      ];

      if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
          success: false,
          message: "Invalid order status",
        });
      }

      filter.status = status;
    }

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const limitNumber = Math.min(
      100,
      Math.max(1, parseInt(limit, 10) || 10)
    );

    const [orders, total] = await Promise.all([
      Order.find(filter)
        .populate("user", "name email")
        .populate("items.product", "name sku")
        .sort({ createdAt: -1 })
        .skip((pageNumber - 1) * limitNumber)
        .limit(limitNumber),
      Order.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      count: orders.length,
      total,
      page: pageNumber,
      totalPages: Math.ceil(total / limitNumber),
      orders,
    });
  } catch (error) {
    next(error);
  }
};



const updateOrderStatus = async (req, res, next) => {
  const session = await mongoose.startSession();

  try {
    const { status } = req.body;

    const transitions = {
      Pending: ["Confirmed", "Cancelled"],
      Confirmed: ["Processing", "Cancelled"],
      Processing: ["Shipped", "Cancelled"],
      Shipped: ["Delivered"],
      Delivered: [],
      Cancelled: [],
    };

    if (!Object.prototype.hasOwnProperty.call(transitions, status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order status",
      });
    }

    let updatedOrder;

    await session.withTransaction(async () => {
      const order = await Order.findById(req.params.id).session(session);

      if (!order) {
        throw new Error("ORDER_NOT_FOUND");
      }

      if (!transitions[order.status].includes(status)) {
        throw new Error("INVALID_STATUS_TRANSITION");
      }

      // Restore stock when cancelling an order
      if (status === "Cancelled") {
        for (const item of order.items) {
          const result = await Product.updateOne(
            { _id: item.product },
            { $inc: { stock: item.quantity } },
            { session }
          );

          if (result.matchedCount !== 1) {
            throw new Error("PRODUCT_RESTORE_FAILED");
          }
        }
      }

      order.status = status;
      await order.save({ session });

      updatedOrder = order;
    });

    const populatedOrder = await Order.findById(updatedOrder._id)
      .populate("user", "name email")
      .populate("items.product", "name sku");

    res.status(200).json({
      success: true,
      message: `Order ${status.toLowerCase()} successfully`,
      order: populatedOrder,
    });
  } catch (error) {
    if (error.message === "ORDER_NOT_FOUND") {
      return res.status(404).json({
        success: false,
        message: "Order not found",
      });
    }

    if (error.message === "INVALID_STATUS_TRANSITION") {
      return res.status(400).json({
        success: false,
        message: "This order status transition is not allowed",
      });
    }

    next(error);
  } finally {
    await session.endSession();
  }
};


module.exports = {
  placeOrder,
  getMyOrders,
  getMyOrderById,
  getAllOrders,
  updateOrderStatus,
};