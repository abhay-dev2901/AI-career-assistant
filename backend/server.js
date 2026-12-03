import dotenv from "dotenv";
import { prisma } from "./lib/prisma.js";
import app from "./app.js";

dotenv.config();

const PORT = process.env.PORT || 5000;
const MAX_DATABASE_ATTEMPTS = 5;

async function checkDatabaseConnection() {
  for (let attempt = 1; attempt <= MAX_DATABASE_ATTEMPTS; attempt++) {
    try {
      await prisma.$queryRaw`SELECT NOW()`;
      return;
    } catch (error) {
      const databaseUnavailable =
        error instanceof Error &&
        error.message.includes("Can't reach database server");

      if (!databaseUnavailable || attempt === MAX_DATABASE_ATTEMPTS) {
        throw error;
      }

      const delayMs = 1000 * 2 ** (attempt - 1);
      console.warn(
        `Database is not reachable yet; retrying in ${delayMs / 1000}s (attempt ${attempt + 1}/${MAX_DATABASE_ATTEMPTS}).`,
      );
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function startServer() {
  try {
    await checkDatabaseConnection();
    console.log("✓ Database connection successful");

    app.listen(PORT, () => {
      console.log("\n" + "=".repeat(50));
      console.log(`🚀 Server is running on port ${PORT}`);
      console.log(`📊 Frontend URL: ${process.env.FRONTEND_URL}`);
      console.log(`🔗 Database: Neon PostgreSQL (${process.env.NODE_ENV})`);
      console.log("=".repeat(50) + "\n");
    });

    process.on("SIGINT", async () => {
      await prisma.$disconnect();
      process.exit(0);
    });

    process.on("SIGTERM", async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
}

startServer();