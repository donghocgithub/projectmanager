import { AppDataSource } from "../config/database";
import { Task, TaskStatus, TaskPriority } from "../models/task.model";
import { Project } from "../models/project.model";
import { LessThan, Not } from "typeorm";

/**
 * 🛠️ CÔNG CỤ 1: Lấy danh sách Task bị trễ hạn
 * Hàm này sẽ được AI Agent gọi khi user hỏi "Có task nào trễ hạn không?"
 */
export const getOverdueTasks = async (projectId: any) => {
  try {
    if (isNaN(Number(projectId))) {
      return { error: "ID dự án không hợp lệ. Vui lòng nhắc người dùng cung cấp ID là một số nguyên (ví dụ: 1, 2, 3)." };
    }

    const taskRepo = AppDataSource.getRepository(Task);
    const today = new Date().toISOString().split('T')[0]; // Format: YYYY-MM-DD
    
    const overdueTasks = await taskRepo.find({
      where: {
        project_id: Number(projectId),
        status: Not(TaskStatus.DONE),
        due_date: LessThan(today), // Hạn chót nhỏ hơn ngày hôm nay
      },
      select: ["id", "title", "status", "due_date", "assigned_to"]
    });

    return overdueTasks;
  } catch (error: any) {
    return { error: `Lỗi truy xuất dữ liệu từ hệ thống: ${error.message}` };
  }
};

/**
 * 🛠️ CÔNG CỤ 2: Thống kê trạng thái dự án
 * Hàm này sẽ được AI gọi khi user hỏi "Tình hình dự án dạo này sao rồi?"
 */
export const getProjectStatus = async (projectId: any) => {
  try {
    if (isNaN(Number(projectId))) {
      return { error: "ID dự án không hợp lệ. Vui lòng nhắc người dùng cung cấp ID là một số nguyên (ví dụ: 1, 2, 3)." };
    }

    const taskRepo = AppDataSource.getRepository(Task);
    
    const allTasks = await taskRepo.find({ where: { project_id: Number(projectId) } });
    
    const statusCount = {
      total: allTasks.length,
      todo: allTasks.filter(t => t.status === TaskStatus.NOT_STARTED).length,
      inProgress: allTasks.filter(t => t.status === TaskStatus.IN_PROGRESS).length,
      done: allTasks.filter(t => t.status === TaskStatus.DONE).length,
    };

    return statusCount;
  } catch (error: any) {
    return { error: `Lỗi truy xuất dữ liệu từ hệ thống: ${error.message}` };
  }
};

/**
 * 🛠️ CÔNG CỤ 3: Học lỏm phong cách của sếp (RAG)
 * Lấy các task cũ của sếp để làm mẫu phân tích phong cách chia việc.
 */
export const getManagerStyle = async (userId: any) => {
  try {
    if (!userId || isNaN(Number(userId))) {
      return { error: "ID người dùng không hợp lệ." };
    }
    const projectRepo = AppDataSource.getRepository(Project);
    const taskRepo = AppDataSource.getRepository(Task);

    // TỰ ĐỘNG BƠM DỮ LIỆU MẪU ĐỂ VƯỢT QUA LỖI THIẾU DATABASE
    try {
      const userCount = await projectRepo.manager.query(`SELECT COUNT(*) FROM users`);
      if (parseInt(userCount[0].count) === 0) {
        await projectRepo.manager.query(`INSERT INTO users (email, full_name, role, is_active, created_at, updated_at) VALUES ('sep@gmail.com', 'Sếp Lớn', 'admin', true, NOW(), NOW())`);
      }
      const projCount = await projectRepo.manager.query(`SELECT COUNT(*) FROM projects`);
      if (parseInt(projCount[0].count) === 0) {
        await projectRepo.manager.query(`INSERT INTO projects (name, created_by, status, "createdAt", "updatedAt") VALUES ('Dự án Tự Động', 1, 'active', NOW(), NOW())`);
      }
    } catch (e) {
      console.log("Seeding error:", e);
    }

    // Lấy 2 dự án gần nhất của user
    const recentProjects = await projectRepo.find({
      where: { created_by: Number(userId) },
      order: { createdAt: 'DESC' },
      select: ["id"], // Bắt buộc chỉ lấy ID để né lỗi cấu trúc DB bị lệch
      take: 2
    });

    if (recentProjects.length === 0) {
      return { style: "Sếp chưa có dự án nào. Hãy tạo task theo chuẩn Agile Scrum." };
    }

    const projectIds = recentProjects.map(p => p.id);
    
    // Lấy 10 task thuộc các dự án đó
    const sampleTasks = await taskRepo.createQueryBuilder("task")
      .where("task.project_id IN (:...projectIds)", { projectIds })
      .orderBy("task.created_at", "DESC")
      .take(10)
      .getMany();

    if (sampleTasks.length === 0) {
      return { style: "Dự án cũ chưa có task. Hãy tạo task ngắn gọn, súc tích." };
    }

    // Trích xuất ngữ cảnh phong cách (Tiêu đề, độ dài mô tả)
    const formattedTasks = sampleTasks.map(t => ({
      title: t.title,
      description_length: t.description ? t.description.length : 0,
      priority: t.priority
    }));

    return {
      message: "Hãy học theo phong cách (độ dài tiêu đề, cách dùng từ) của các task mẫu này:",
      sampleTasks: formattedTasks
    };
  } catch (error: any) {
    return { error: `Lỗi đọc phong cách sếp: ${error.message}` };
  }
};

/**
 * 🛠️ CÔNG CỤ 4: Tự động đẻ Task (Write Tool)
 * Ghi trực tiếp các task do AI nghĩ ra vào Database.
 */
export const autoGenerateTasks = async (projectId: any, tasksData: any[], userId: any) => {
  try {
    if (isNaN(Number(projectId))) {
      return { error: "ID dự án không hợp lệ." };
    }
    if (!Array.isArray(tasksData) || tasksData.length === 0) {
      return { error: "Danh sách task bị rỗng." };
    }
    if (tasksData.length > 20) {
       return { error: "Chỉ được tạo tối đa 20 task một lần để tránh spam DB." };
    }

    const taskRepo = AppDataSource.getRepository(Task);
    const newTasks = tasksData.map(data => taskRepo.create({
        project_id: Number(projectId),
        title: data.title,
        description: data.description || "",
        priority: data.priority || TaskPriority.MEDIUM,
        status: TaskStatus.NOT_STARTED,
        created_by: userId ? Number(userId) : 1, 
      })
    );

    await taskRepo.save(newTasks);
    return { success: true, message: `Tuyệt vời! Đã tự động tạo thành công ${newTasks.length} task vào dự án ${projectId}.` };
  } catch (error: any) {
    return { error: `Lỗi tạo task: ${error.message}` };
  }
};
