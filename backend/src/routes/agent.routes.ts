import { Router } from "express";
import { chatWithAgent } from "../controllers/agent.controller";

const router = Router();

// Đây là Endpoint duy nhất để Frontend gọi lên khi User chat
// Đường dẫn sẽ là: POST /api/agent/chat
router.post("/chat", chatWithAgent);

export default router;
