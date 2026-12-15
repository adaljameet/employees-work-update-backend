const mongoose = require('mongoose');
const { setMongoConnected } = require('../utils/dbStore');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/ems_db', {
      serverSelectionTimeoutMS: 2000
    });
    setMongoConnected(true);
    console.log(`[Database] MongoDB Connected: ${conn.connection.host}`);
    return true;
  } catch (error) {
    setMongoConnected(false);
    console.warn(`[Database] MongoDB connection error (${error.message}). Using resilient embedded persistent storage mode.`);
    return false;
  }
};

module.exports = connectDB;
