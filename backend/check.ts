import { AppDataSource } from "./src/config/database";

async function check() {
  await AppDataSource.initialize();
  const users = await AppDataSource.query(`SELECT * FROM users`);
  console.log("Users:", users);
  const projects = await AppDataSource.query(`SELECT * FROM projects`);
  console.log("Projects:", projects);
  process.exit(0);
}
check();
