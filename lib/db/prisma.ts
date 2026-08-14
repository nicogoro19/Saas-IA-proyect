import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
 
// Evita crear múltiples instancias de PrismaClient en desarrollo
// (Next.js recarga módulos en caliente y sin esto se generarían
// conexiones nuevas a la base en cada hot-reload).
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};
 
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
 
export const prisma =
  globalForPrisma.prisma ?? new PrismaClient({ adapter });
 
if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
 