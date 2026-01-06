-- AlterTable
ALTER TABLE "exams" ADD COLUMN     "scheduledTime" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "createdByAdminId" INTEGER;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
