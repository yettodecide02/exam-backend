-- CreateTable
CREATE TABLE "exam_keys" (
    "id" SERIAL NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "examId" INTEGER NOT NULL,

    CONSTRAINT "exam_keys_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "exam_keys" ADD CONSTRAINT "exam_keys_examId_fkey" FOREIGN KEY ("examId") REFERENCES "exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;
