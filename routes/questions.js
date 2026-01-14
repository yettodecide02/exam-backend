const express = require("express");
const { PrismaClient } = require("@prisma/client");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");

const router = express.Router();
const prisma = new PrismaClient();

const VALID_SUBJECTS = ["MATH", "PHYSICS", "CHEMISTRY"];
const VALID_QUESTION_TYPES = ["MCQ", "FILL_IN_THE_BLANKS"];

// Create question (Admin only)
router.post("/", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const {
      questionText,
      questionImage,
      questionType,
      subject,
      correctAnswer,
      marks,
      options,
    } = req.body;

    if (!questionText || !questionType || !correctAnswer || !subject) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (!VALID_QUESTION_TYPES.includes(questionType)) {
      return res.status(400).json({ error: "Invalid question type" });
    }

    if (!VALID_SUBJECTS.includes(subject)) {
      return res.status(400).json({ error: "Invalid subject" });
    }

    if (questionType === "MCQ" && (!options || options.length === 0)) {
      return res.status(400).json({ error: "MCQ questions must have options" });
    }

    const question = await prisma.question.create({
      data: {
        questionText,
        questionImage: questionImage || null,
        questionType,
        subject,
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
        options: { orderBy: { order: "asc" } },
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
     where: {
       createdAt: {
         gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
       },
       examQuestions: {
         none: {},
       },
     },
     include: {
       options: { orderBy: { order: "asc" } },
       examQuestions: {
         include: {
           exam: { select: { title: true } },
         },
       },
     },
     orderBy: { id: "asc" },
   });

    const subjects = ["MATH", "PHYSICS", "CHEMISTRY"];

    const result = {
      unused: {},
      used: {},
    };

    subjects.forEach((s) => {
      result.unused[s] = [];
      result.used[s] = [];
    });

    questions.forEach((q) => {
      const formatted = {
        id: q.id,
        questionText: q.questionText,
        questionType: q.questionType,
        subject: q.subject,
        marks: q.marks,
        options: q.options,
        examTitles: q.examQuestions.map((eq) => eq.exam.title),
      };

      if (q.examQuestions.length === 0) {
        result.unused[q.subject].push(formatted);
      } else {
        result.used[q.subject].push(formatted);
      }
    });

    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});


// Get single question (Admin only)
router.get("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const question = await prisma.question.findUnique({
      where: { id: Number(req.params.id) },
      include: {
        options: { orderBy: { order: "asc" } },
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
      subject,
      correctAnswer,
      marks,
      options,
    } = req.body;

    if (subject && !VALID_SUBJECTS.includes(subject)) {
      return res.status(400).json({ error: "Invalid subject" });
    }

    if (questionType && !VALID_QUESTION_TYPES.includes(questionType)) {
      return res.status(400).json({ error: "Invalid question type" });
    }

    const question = await prisma.question.update({
      where: { id: Number(req.params.id) },
      data: {
        questionText,
        questionImage: questionImage ?? null,
        questionType,
        subject,
        correctAnswer,
        marks,
      },
    });

    if (questionType === "MCQ") {
      if (options && options.length > 0) {
        await prisma.option.deleteMany({
          where: { questionId: question.id },
        });

        await prisma.option.createMany({
          data: options.map((opt, index) => ({
            optionText: opt.text || null,
            optionImage: opt.image || null,
            order: index + 1,
            questionId: question.id,
          })),
        });
      }
    } else {
      await prisma.option.deleteMany({
        where: { questionId: question.id },
      });
    }

    const updatedQuestion = await prisma.question.findUnique({
      where: { id: question.id },
      include: {
        options: { orderBy: { order: "asc" } },
      },
    });

    res.json({ message: "Question updated", question: updatedQuestion });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Delete question (Admin only)
router.delete("/:id", authMiddleware, adminMiddleware, async (req, res) => {
  try {
    const question = await prisma.question.delete({
      where: { id: Number(req.params.id) },
    });

    res.json({ message: "Question deleted", question });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
