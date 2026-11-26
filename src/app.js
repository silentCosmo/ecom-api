const express = require("express");
const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const categoryRoutes = require("./routes/categoryRoutes");
const productRoutes = require("./routes/productRoutes");
const orderRoutes = require("./routes/orderRoutes");
const errorMiddleware = require("./middleware/errorMiddleware");

const { authLimiter } = require("./middleware/rateLimitMiddleware");

const morgan = require("morgan");


const app = express();

app.use(morgan("dev"));
app.use(express.json());

app.get("/", (req, res)=>{
    res.status(200).json({
        success: true,
        message: "Ecom API is running!"
    });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/products", productRoutes);
app.use("/api/orders", orderRoutes);

app.use(errorMiddleware);

module.exports = app;