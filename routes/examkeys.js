const express = require("express");
const { PrismaClient } = require("@prisma/client");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();
const prisma = new PrismaClient();

router.post("/:examId", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const examId = Number(req.params.examId);
    const { data } = req.body;

    // -------- Validation --------
    if (!examId || isNaN(examId)) {
      return res.status(400).json({ error: "Valid examId is required" });
    }

    if (!data || typeof data !== "string") {
      return res.status(400).json({ error: "PDF base64 data is required" });
    }

    // -------- Check exam exists --------
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
    });

    if (!exam) {
      return res.status(404).json({ error: "Exam not found" });
    }

    // -------- Convert base64 to Buffer --------
    const pdfBuffer = Buffer.from(data, "base64");

    // -------- Check existing key --------
    const existingKey = await prisma.examKey.findFirst({
      where: { examId },
    });

    // -------- Update if exists --------
    if (existingKey) {
      const updatedKey = await prisma.examKey.update({
        where: { id: existingKey.id },
        data: { data: pdfBuffer },
      });

      return res.json({
        message: "Exam key updated successfully",
        examKeyId: updatedKey.id,
      });
    }

    // -------- Create new key --------
    const examKey = await prisma.examKey.create({
      data: {
        examId,
        data: pdfBuffer,
      },
    });

    return res.status(201).json({
      message: "Exam key created successfully",
      examKeyId: examKey.id,
    });
  } catch (error) {
    console.error("Exam key create/update error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

router.get("/:examId", authMiddleware, async (req, res) => {
  try {
    const examId = Number(req.params.examId);

    if (!examId) {
      return res.status(400).json({ error: "Invalid examId" });
    }

    const examKey = await prisma.examKey.findFirst({
      where: { examId },
    });

    if (!examKey) {
      return res.status(404).json({ error: "Exam key not found" });
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=exam-${examId}-answer-key.pdf`
    );

    // ✅ SEND RAW BYTES
    return res.send(Buffer.from(examKey.data));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Internal server error" });
  }
});


/**
 * =========================================================
 * DELETE EXAM KEY
 * Admin only
 * DELETE /api/examkeys/:keyId
 * =========================================================
 */
router.delete("/:keyId", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const keyId = Number(req.params.keyId);

    if (!keyId || isNaN(keyId)) {
      return res.status(400).json({ error: "Valid keyId is required" });
    }

    const examKey = await prisma.examKey.findUnique({
      where: { id: keyId },
    });

    if (!examKey) {
      return res.status(404).json({ error: "Exam key not found" });
    }

    await prisma.examKey.delete({
      where: { id: keyId },
    });

    return res.json({ message: "Exam key deleted successfully" });
  } catch (error) {
    console.error("Exam key delete error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
