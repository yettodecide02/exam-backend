const express = require("express");
const { PrismaClient } = require("@prisma/client");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();
const prisma = new PrismaClient();

// Create question (Admin only)
router.post("/", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const {
      questionText,
      questionImage,
      questionType,
      correctAnswer,
      marks,
      options,
    } = req.body;

    if (!questionText || !questionType || !correctAnswer) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (!["MCQ", "FILL_IN_THE_BLANKS"].includes(questionType)) {
      return res.status(400).json({ error: "Invalid question type" });
    }

    // Validate options only for MCQ
    if (questionType === "MCQ" && (!options || options.length === 0)) {
      return res.status(400).json({ error: "MCQ questions must have options" });
    }

    const question = await prisma.question.create({
      data: {
        questionText,
        questionImage: questionImage || null,
        questionType,
        correctAnswer,
        marks: marks || 1,
        options:
          questionType === "MCQ"
            ? {
                create: options.map((opt, index) => ({
                  optionText: opt.text || null,
                  optionImage: opt.image || null,
                  order: index + 1,
                })),
              }
            : undefined,
      },
      include: {
        options: true,
      },
    });

    res.status(201).json({ message: "Question created", question });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get all questions (Admin only)
router.get("/", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const questions = await prisma.question.findMany({
      include: {
        options: {
          orderBy: { order: "asc" },
        },
      },
      orderBy: { id: "asc" },
    });

    res.json({ questions });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get single question (Admin only)
router.get("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const question = await prisma.question.findUnique({
      where: { id: parseInt(req.params.id) },
      include: {
        options: {
          orderBy: { order: "asc" },
        },
      },
    });

    if (!question) {
      return res.status(404).json({ error: "Question not found" });
    }

    res.json({ question });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Update question (Admin only)
router.put("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const {
      questionText,
      questionImage,
      questionType,
      correctAnswer,
      marks,
      options,
    } = req.body;

    const question = await prisma.question.update({
      where: { id: parseInt(req.params.id) },
      data: {
        questionText,
        questionImage: questionImage || null,
        questionType,
        correctAnswer,
        marks,
      },
      include: {
        options: {
          orderBy: { order: "asc" },
        },
      },
    });

    // Handle options only for MCQ questions
    if (questionType === "MCQ") {
      if (options && options.length > 0) {
        // Delete existing options
        await prisma.option.deleteMany({
          where: { questionId: question.id },
        });

        // Create new options
        await prisma.option.createMany({
          data: options.map((opt, index) => ({
            optionText: opt.text || null,
            optionImage: opt.image || null,
            order: index + 1,
            questionId: question.id,
          })),
        });

        question.options = options;
      }
    } else {
      // Delete options for FILL_IN_THE_BLANKS
      await prisma.option.deleteMany({
        where: { questionId: question.id },
      });
      question.options = [];
    }

    res.json({ message: "Question updated", question });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Delete question (Admin only)
router.delete("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const question = await prisma.question.delete({
      where: { id: parseInt(req.params.id) },
    });

    res.json({ message: "Question deleted", question });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
