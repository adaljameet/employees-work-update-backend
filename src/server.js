require('dotenv').config();
const app = require('./app');
const connectDB = require('./config/db');
const seedDatabase = require('./utils/seed');

const PORT = process.env.PORT || 5050;

const startServer = async () => {
  await connectDB();
  await seedDatabase();

  app.listen(PORT, () => {
    console.log(`====================================================`);
    console.log(` EMS Enterprise Server active on http://localhost:${PORT}`);
    console.log(` Mode: ${process.env.NODE_ENV || 'development'}`);
    console.log(` Base API: http://localhost:${PORT}/api/v1`);
    console.log(` Unified Web App: http://localhost:${PORT}`);
    console.log(`====================================================`);
  });
};

startServer();
