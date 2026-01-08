/*
  Warnings:

  - Added the required column `subject` to the `questions` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "Subject" AS ENUM ('MATH', 'PHYSICS', 'CHEMISTRY');

-- AlterTable
ALTER TABLE "questions" ADD COLUMN     "subject" "Subject" NOT NULL,
ALTER COLUMN "marks" SET DEFAULT 4;
