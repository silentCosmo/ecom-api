const mongoose = require("mongoose");

const connectDB = async ()=> {
    try {
        await mongoose.connect(process.env.MONGODB_URI);
        console.log("MongoDB connected successfully");
        return mongoose;
    } catch (err) {
        console.dir(err)
        process.exit(1);
    }
};

module.exports = connectDB;