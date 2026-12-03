import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Kanban columns, in board order.
const STATUSES = [
  { name: "Applied", position: 1, isTerminal: false },
  { name: "Screening", position: 2, isTerminal: false },
  { name: "Interview", position: 3, isTerminal: false },
  { name: "Offer", position: 4, isTerminal: false },
  { name: "Hired", position: 5, isTerminal: true },
  { name: "Rejected", position: 6, isTerminal: true },
  { name: "Withdrawn", position: 7, isTerminal: true },
];

const SKILLS = [
  "JavaScript", "TypeScript", "Python", "Java", "Node.js", "React",
  "Next.js", "Spring Boot", "PostgreSQL", "Docker", "Git", "SQL",
];

async function main() {
  await prisma.$transaction([
    ...STATUSES.map((status) => prisma.applicationStatus.upsert({
      where: { name: status.name },
      update: { position: status.position, isTerminal: status.isTerminal },
      create: status,
    })),
    prisma.skill.createMany({ data: SKILLS.map((name) => ({ name })), skipDuplicates: true }),
  ]);
  console.log(`Seeded ${STATUSES.length} statuses and ${SKILLS.length} skills.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
