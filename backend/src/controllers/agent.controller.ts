import { Request, Response } from "express";
import { aiAgent } from "../services/ai.service";
import { getOverdueTasks, getProjectStatus, getManagerStyle, autoGenerateTasks } from "../services/agentTools.service";

// ==========================================
// 1. BẢN KHAI BÁO CÔNG CỤ (Sắc bén & Chặt chẽ)
// ==========================================
const toolsSchema: any = [
  {
    type: "function",
    function: {
      name: "getOverdueTasks",
      description: "CHỈ SỬ DỤNG khi người dùng muốn biết danh sách các task trễ hạn, chậm tiến độ. BẮT BUỘC phải truyền projectId.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "number", description: "ID của dự án (số nguyên)" },
        },
        required: ["projectId"], // Slot Filling: Ép AI phải tự hỏi ID nếu user không cung cấp
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getProjectStatus",
      description: "CHỈ SỬ DỤNG khi người dùng hỏi về tiến độ, tình trạng tổng quan của dự án (bao nhiêu task Todo, In Progress, Done).",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "number", description: "ID của dự án (số nguyên)" },
        },
        required: ["projectId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "getManagerStyle",
      description: "CHỈ SỬ DỤNG khi người dùng yêu cầu tạo mới các task. Công cụ này sẽ giúp bạn lôi các dự án cũ của họ ra để BẮT CHƯỚC phong cách đặt tiêu đề, mô tả.",
      parameters: {
        type: "object",
        properties: {
          userId: { type: "number", description: "ID của người dùng hiện tại" },
        },
        required: ["userId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "autoGenerateTasks",
      description: "Sử dụng để GHI HÀNG LOẠT task mới vào Database sau khi đã suy nghĩ xong.",
      parameters: {
        type: "object",
        properties: {
          projectId: { type: "number", description: "ID của dự án" },
          userId: { type: "number", description: "ID của người dùng hiện tại" },
          tasksData: {
            type: "array",
            description: "Mảng danh sách các task cần tạo",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                description: { type: "string" },
                priority: { type: "string", enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"] }
              },
              required: ["title"]
            }
          }
        },
        required: ["projectId", "userId", "tasksData"],
      },
    }
  }
];

export const chatWithAgent = async (req: Request, res: Response): Promise<any> => {
  try {
    const { message, projectId, userId, chatHistory = [] } = req.body;
    
    // ==========================================
    // 2. TIÊM BỐI CẢNH (Kịch bản nhập vai)
    // ==========================================
    const today = new Date().toLocaleDateString('vi-VN');
    const systemPrompt = {
      role: "system",
      content: `Bạn là Scrum Master AI của nền tảng Project Manager. 
      Hôm nay là ngày ${today}. 
      Thông tin người dùng hiện tại:
      - ID Dự án ngầm định: ${projectId}
      - ID Người dùng (sếp) ngầm định: ${userId}
      
      QUY TẮC SINH TỬ:
      - Luôn trả lời bằng tiếng Việt, phong cách chuyên nghiệp, súc tích.
      - Bạn CHỈ ĐƯỢC PHÉP trả lời dựa trên kết quả của các công cụ (Tools) được cấp.
      - TRƯỚC KHI tạo task mới (autoGenerateTasks), BẮT BUỘC phải gọi getManagerStyle để học lỏm phong cách của sếp trước, sau đó mới dùng phong cách đó để viết task.
      - LƯU Ý QUAN TRỌNG VỀ TẠO TASK: Nếu người dùng yêu cầu "tạo task", bạn ĐƯỢC PHÉP phát huy sự sáng tạo và TỰ ĐỘNG NGHĨ RA nội dung các task phù hợp với dự án, không cần hỏi lại nội dung chi tiết. Chỉ cấm bịa ra dữ liệu khi báo cáo tiến độ.
      - Nếu người dùng hỏi chuyện ngoài lề (không liên quan đến dự án), hãy từ chối lịch sự.`
    };

    // Nhồi nhét: Kịch bản + Lịch sử trí nhớ + Tin nhắn mới của user
    const messages = [systemPrompt, ...chatHistory, { role: "user", content: message }];

    // ==========================================
    // 3. VÒNG LẶP ĐIỀU PHỐI (True Agent Loop)
    // ==========================================
    
    let aiResponse = await aiAgent.chat.completions.create({
      model: "claude-opus-5-thinking",
      messages: messages,
      tools: toolsSchema,
      tool_choice: "auto",
    });

    let aiMessage = aiResponse.choices[0].message;

    // Chừng nào AI còn muốn gọi công cụ, thì còn cho nó chạy tiếp
    while (aiMessage.tool_calls && aiMessage.tool_calls.length > 0) {
      messages.push(aiMessage); // Lưu lại hành động gọi tool

      // Chạy các công cụ AI yêu cầu trong lượt này
      for (const toolCall of (aiMessage.tool_calls as any[])) {
        const args = JSON.parse(toolCall.function.arguments);
        let toolResult;

        if (toolCall.function.name === "getOverdueTasks") {
          toolResult = await getOverdueTasks(args.projectId || projectId);
        } else if (toolCall.function.name === "getProjectStatus") {
          toolResult = await getProjectStatus(args.projectId || projectId);
        } else if (toolCall.function.name === "getManagerStyle") {
          toolResult = await getManagerStyle(args.userId || 1);
        } else if (toolCall.function.name === "autoGenerateTasks") {
          toolResult = await autoGenerateTasks(args.projectId || projectId, args.tasksData, args.userId || 1);
        } else {
          toolResult = { error: "Công cụ không tồn tại." };
        }

        // Bơm kết quả vào lịch sử
        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(toolResult),
        });
      }

      // Gửi lại lịch sử (đã có kết quả tool) cho AI để nó quyết định bước tiếp theo
      // Quan trọng: Phải GỬI LẠI TOOLS để nó biết nó vẫn có quyền xài tool tiếp
      aiResponse = await aiAgent.chat.completions.create({
        model: "claude-opus-5-thinking",
        messages: messages,
        tools: toolsSchema,
      });

      aiMessage = aiResponse.choices[0].message;
    }

    // Khi AI không gọi tool nữa, nó sẽ trả lời bằng chữ
    return res.json({ reply: aiMessage.content });

  } catch (error) {
    console.error("Agent Controller Error:", error);
    return res.status(500).json({ error: "Có lỗi xảy ra trong não bộ AI" });
  }
};
