const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        console.log('Attempting to connect to MongoDB...');
        console.log('URI:', process.env.MONGO_URI ? process.env.MONGO_URI.replace(/\/\/.*@/, '//<credentials>@') : 'NOT SET');
        
        const conn = await mongoose.connect(process.env.MONGO_URI, {
            serverSelectionTimeoutMS: 5000, // Timeout after 5 seconds
            socketTimeoutMS: 45000, // Close sockets after 45 seconds
        });
        
        console.log(`✅ MongoDB Atlas Connected: ${conn.connection.host}`);
        console.log(`📊 Database: ${conn.connection.name}`);
    } catch (error) {
        console.error('❌ MongoDB Connection Error:');
        console.error('Message:', error.message);
        console.error('Code:', error.code);
        console.error('Name:', error.name);
        
        // Don't exit - let the server run even without DB for debugging
        console.log('⚠️ Server will continue running without database...');
    }
};

module.exports = connectDB;