const express = require("express");
const { PrismaClient } = require("@prisma/client");
const {
  authMiddleware,
  studentMiddleware,
  adminMiddleware,
} = require("../middleware/auth");

const router = express.Router();
const prisma = new PrismaClient();

// Start exam (Student)
router.post(
  "/start/:examId",
  authMiddleware,
  studentMiddleware,
  async (req, res) => {
    try {
      const studentId = req.user.id;
      const examId = parseInt(req.params.examId);

      // Verify student exists in database
      const student = await prisma.user.findUnique({
        where: { id: studentId, role: "STUDENT" },
      });

      if (!student) {
        return res.status(404).json({ error: "Student not found" });
      }

      // Check if student already has a submission
      const existingSubmission = await prisma.studentSubmission.findUnique({
        where: {
          studentId_examId: { studentId, examId },
        },
      });

      if (existingSubmission) {
        return res
          .status(400)
          .json({ error: "You have already attempted this exam" });
      }

      const exam = await prisma.exam.findUnique({
        where: { id: examId },
      });

      if (!exam || exam.status !== "PUBLISHED") {
        return res
          .status(404)
          .json({ error: "Exam not found or not published" });
      }

      const submission = await prisma.studentSubmission.create({
        data: {
          studentId,
          examId,
          startTime: new Date(),
        },
      });

      res.status(201).json({
        message: "Exam started",
        submission: {
          id: submission.id,
          startTime: submission.startTime,
          durationMinutes: exam.totalDuration,
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Submit answer (Student)
router.post(
  "/:submissionId/answer",
  authMiddleware,
  studentMiddleware,
  async (req, res) => {
    try {
      const { questionId, selectedAnswer } = req.body;
      const submissionId = parseInt(req.params.submissionId);
      const studentId = req.user.id;

      if (!questionId) {
        return res.status(400).json({ error: "Question ID is required" });
      }

      const submission = await prisma.studentSubmission.findUnique({
        where: { id: submissionId },
      });

      if (!submission || submission.studentId !== studentId) {
        return res.status(403).json({ error: "Unauthorized" });
      }

      if (submission.submitted) {
        return res.status(400).json({ error: "Exam already submitted" });
      }

      if (selectedAnswer === null || selectedAnswer === "") {
        await prisma.studentAnswer.deleteMany({
          where: { submissionId, questionId },
        });

        return res.json({ message: "Answer cleared" });
      }

      const answer = await prisma.studentAnswer.upsert({
        where: {
          submissionId_questionId: { submissionId, questionId },
        },
        create: {
          submissionId,
          studentId,
          questionId,
          selectedAnswer,
        },
        update: {
          selectedAnswer,
        },
      });

      res.json({ message: "Answer saved", answer });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);


// Submit exam (Student)
router.post(
  "/:submissionId/submit",
  authMiddleware,
  studentMiddleware,
  async (req, res) => {
    try {
      const submissionId = parseInt(req.params.submissionId);
      const studentId = req.user.id;

      const submission = await prisma.studentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          exam: {
            include: {
              examQuestions: {
                include: {
                  question: true,
                },
              },
            },
          },
          answers: {
            include: {
              question: true,
            },
          },
        },
      });

      if (!submission || submission.studentId !== studentId) {
        return res.status(403).json({ error: "Unauthorized" });
      }

      if (submission.submitted) {
        return res.status(400).json({ error: "Exam already submitted" });
      }

      // Calculate score
      let correctAnswers = 0;
      let totalMarks = 0;
      let obtainedMarks = 0;
      let wrongAnswers = 0;


      submission.exam.examQuestions.forEach((examQuestion) => {
        totalMarks += examQuestion.question.marks;

        const studentAnswer = submission.answers.find(
          (ans) => ans.questionId === examQuestion.question.id
        );

        if (studentAnswer) {
          if (
            studentAnswer.selectedAnswer === examQuestion.question.correctAnswer
          ) {
            correctAnswers += 1;
            obtainedMarks += examQuestion.question.marks;
          } else {
            wrongAnswers += 1;
          }
        }
      });
      const finalScore = obtainedMarks - wrongAnswers;


      const percentage =
        totalMarks > 0 ? (finalScore / totalMarks) * 100 : 0;

      // Update submission
      const updatedSubmission = await prisma.studentSubmission.update({
        where: { id: submissionId },
        data: {
          submitted: true,
          endTime: new Date(),
          score: finalScore,
        },
      });

      // Create result
      const result = await prisma.result.create({
        data: {
          studentId,
          submissionId,
          totalMarks,
          obtainedMarks: finalScore,
          percentage,
          correctAnswers,
          totalQuestions: submission.exam.examQuestions.length,
        },
      });

      res.json({
        message: "Exam submitted",
        result: {
          finalScore,
          totalMarks,
          percentage: percentage.toFixed(2),
          correctAnswers,
          totalQuestions: submission.exam.examQuestions.length,
        },
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Get exam submission details (Student & Admin)
router.get("/:submissionId", authMiddleware, async (req, res) => {
  try {
    const submissionId = parseInt(req.params.submissionId);

    const submission = await prisma.studentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        exam: {
          include: {
            examQuestions: {
              include: {
                question: {
                  include: {
                    options: {
                      orderBy: { order: "asc" },
                      select: {
                        id: true,
                        optionText: true,
                        optionImage: true,
                        order: true,
                      },
                    },
                  },
                },
              },
              orderBy: { order: "asc" },
            },
          },
        },
        answers: true,
        result: true,
      },
    });

    if (!submission) {
      return res.status(404).json({ error: "Submission not found" });
    }

    // Check authorization
    if (req.user.role === "STUDENT" && submission.studentId !== req.user.id) {
      return res.status(403).json({ error: "Unauthorized" });
    }

    res.json({ submission });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "Server error" });
  }
});

// Get result (Student)
router.get(
  "/:submissionId/result",
  authMiddleware,
  studentMiddleware,
  async (req, res) => {
    try {
      const submissionId = parseInt(req.params.submissionId);
      const studentId = req.user.id;

      const submission = await prisma.studentSubmission.findUnique({
        where: { id: submissionId },
      });

      if (!submission || submission.studentId !== studentId) {
        return res.status(403).json({ error: "Unauthorized" });
      }

      const result = await prisma.result.findUnique({
        where: { submissionId },
      });

      if (!result) {
        return res.status(404).json({ error: "Result not found" });
      }

      res.json({ result });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Get my submissions (Student)
router.get(
  "/student/my-submissions",
  authMiddleware,
  studentMiddleware,
  async (req, res) => {
    try {
      const studentId = req.user.id;

      const submissions = await prisma.studentSubmission.findMany({
        where: { studentId },
        include: {
          exam: true,
          result: true,
        },
        orderBy: { startTime: "desc" },
      });

      res.json({
        submissions: submissions.map((sub) => ({
          id: sub.id,
          examId: sub.examId,
          startTime: sub.startTime,
          endTime: sub.endTime,
          submitted: sub.submitted,
          score: sub.score,
          result: sub.result,
        })),
      });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

// Get all student submissions for exam (Admin)
router.get(
  "/exam/:examId",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const examId = parseInt(req.params.examId);

      const submissions = await prisma.studentSubmission.findMany({
        where: { examId },
        include: {
          student: {
            select: { id: true, email: true, name: true },
          },
          result: true,
        },
        orderBy: { createdAt: "desc" },
      });

      res.json({ submissions });
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: "Server error" });
    }
  }
);

module.exports = router;
