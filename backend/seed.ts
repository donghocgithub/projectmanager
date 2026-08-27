import { AppDataSource } from "./src/config/database";
import { User, UserRole } from "./src/models/user.model";
import { Project, ProjectStatus } from "./src/models/project.model";

async function seed() {
  try {
    await AppDataSource.initialize();
    console.log("✅ DB Connected");

    const userRepo = AppDataSource.getRepository(User);
    const projectRepo = AppDataSource.getRepository(Project);

    // Bơm User
    let user = await userRepo.findOne({ where: { id: 1 } });
    if (!user) {
      user = userRepo.create({
        email: "sep@gmail.com",
        full_name: "Sếp Lớn",
        role: UserRole.ADMIN,
        is_active: true
      });
      await userRepo.save(user);
      console.log("✅ Đã tạo User số 1");
    }

    // Bơm Project
    let project = await projectRepo.findOne({ where: { id: 1 } });
    if (!project) {
      project = projectRepo.create({
        name: "Dự án Siêu Cấp",
        description: "Dự án test AI",
        created_by: user.id,
        status: ProjectStatus.ACTIVE
      });
      await projectRepo.save(project);
      console.log("✅ Đã tạo Dự án số 1");
    }

    console.log("🎉 XONG! Dữ liệu mẫu đã sẵn sàng.");
    process.exit(0);
  } catch (err) {
    console.error("Lỗi:", err);
    process.exit(1);
  }
}

seed();
